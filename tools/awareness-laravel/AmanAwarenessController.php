<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

/**
 * Aman Awareness test proxy (Laravel). Same contract as tools/awareness-proxy/server.mjs:
 *   GET  /api/aman/health              -> {ok, mock, provider, model, minIntervalMs}
 *   POST /api/aman/awareness/analyze   {imageBase64, previousBase64?} -> {analysis:{events, scene}, upstreamMs, mock}
 *   POST /api/aman/awareness/describe  {imageBase64, lang} -> {en, ar, provider, upstreamMs}
 *
 * The Azure key lives only in this server's .env. Frames are forwarded to Azure in memory and
 * never written to disk or logged. Mapping rules mirror tools/awareness-proxy/azure-vision.mjs
 * (keep both in sync).
 */
class AmanAwarenessController extends Controller
{
    // Frame spacing. Free tier (F0, 20 calls/min) needs 3100. Standard (S1, 10 calls/s): set
    // AMAN_MIN_INTERVAL_MS=1000 in .env. Clamped to 1000..10000.
    private const DEFAULT_MIN_INTERVAL_MS = 3100;
    // Frames analysed at the same time. F0: 1. S1: set AMAN_MAX_IN_FLIGHT=2 so a 2 s Azure call
    // doesn't hold the next frame back. Clamped to 1..3. Sent to the app in /health.
    private const DEFAULT_MAX_IN_FLIGHT = 1;
    // Network jitter: a frame sent on time may arrive a little early.
    private const SPACING_TOLERANCE_MS = 250;
    private const SLOT_MAX_AGE_MS = 10000; // a crashed request frees its slot after this
    private const STAIRS_CAPTION = '/\b(stairs?|staircases?|stairways?|steps|escalators?)\b/i';
    private const STAIRS_CAPTION_CONFIDENCE = 0.75; // caption only: needs 2 frames in a row
    private const MAX_BASE64_BYTES = 400000;   // ~300 KB JPEG
    private const NEAR_HEIGHT = 0.5;
    private const OBSTACLE_HEIGHT = 0.45;
    private const APPROACH_GROWTH = 1.25;
    private const PREVIOUS_MAX_AGE_MS = 5000;
    private const STAIRS_TAGS = ['stairs', 'staircase', 'stairway', 'steps', 'step', 'escalator'];
    private const STAIRS_MIN_CONFIDENCE = 0.6;
    private const HUGE_HEIGHT = 0.7;
    private const HUGE_WIDTH = 0.6;
    private const CLOSE_UP = '/\bclose[- ]?up\b/i';
    private const CLOSE_UP_TAG_MIN_CONFIDENCE = 0.6;
    private const CLOSE_UP_CONFIDENCE = 0.75;
    private const MUSE_URL = 'https://api.meta.ai/v1/chat/completions';
    // Last Meta error (status + message, never the key), returned to the app for diagnosis.
    private ?string $museError = null;
    private const DESCRIBE_PER_MINUTE = 30; // "What's in front of me?" requests, all users together

    private function minIntervalMs(): int
    {
        $value = (int) (config('services.aman.min_interval_ms') ?: env('AMAN_MIN_INTERVAL_MS', self::DEFAULT_MIN_INTERVAL_MS));
        return max(1000, min(10000, $value));
    }

    private function maxInFlight(): int
    {
        $value = (int) (config('services.aman.max_in_flight') ?: env('AMAN_MAX_IN_FLIGHT', self::DEFAULT_MAX_IN_FLIGHT));
        return max(1, min(3, $value));
    }

    private function setting(string $key): ?string
    {
        $map = ['endpoint' => 'AZURE_VISION_ENDPOINT', 'key' => 'AZURE_VISION_KEY', 'token' => 'AMAN_TEST_TOKEN'];
        return config("services.aman.$key") ?: env($map[$key]);
    }

    private function authorized(Request $request): bool
    {
        $token = $this->setting('token');
        return $token && hash_equals($token, (string) $request->header('X-Aman-Token'));
    }

    public function health(Request $request): JsonResponse
    {
        if (!$this->authorized($request)) {
            return response()->json(['ok' => false, 'error' => 'unauthorized'], 401);
        }
        Cache::forget('aman:previous');
        return response()->json([
            'ok' => $this->analyzeProvider() === 'muse' || (bool) ($this->setting('endpoint') && $this->setting('key')),
            'mock' => false,
            'provider' => $this->analyzeProvider(),
            'model' => $this->analyzeProvider() === 'muse' ? 'muse-spark-1.3' : 'azure-vision-3.2',
            'minIntervalMs' => $this->minIntervalMs(),
            'maxInFlight' => $this->maxInFlight(),
            // Which model answers "What's in front of me?" (shows the Meta key is set, never the key).
            'describeModel' => $this->metaKey() ? 'muse-spark-1.3' : 'azure-vision-3.2',
        ]);
    }

    public function analyze(Request $request): JsonResponse
    {
        if (!$this->authorized($request)) {
            return response()->json(['error' => 'unauthorized'], 401);
        }
        $image = (string) $request->input('imageBase64', '');
        if (!str_starts_with($image, '/9j/') || strlen($image) > self::MAX_BASE64_BYTES) {
            return response()->json(['error' => 'imageBase64 must be a JPEG under 300 KB'], 400);
        }
        $bytes = base64_decode($image, true);
        if ($bytes === false) {
            return response()->json(['error' => 'invalid base64'], 400);
        }

        // At most maxInFlight frames at once, spaced at least MIN_INTERVAL_MS apart (protects the
        // Azure quota). The lock only guards this short check, not the Azure call.
        $now = (int) round(microtime(true) * 1000);
        $slot = bin2hex(random_bytes(6));
        $gate = Cache::lock('aman:gate', 5);
        try {
            $gate->block(2);
        } catch (\Throwable $e) {
            return response()->json(['error' => 'busy'], 429);
        }
        try {
            $slots = array_filter((array) Cache::get('aman:slots', []), fn ($t) => $now - $t < self::SLOT_MAX_AGE_MS);
            if (count($slots) >= $this->maxInFlight()) {
                return response()->json(['error' => 'busy'], 429);
            }
            if ($now - (int) Cache::get('aman:last', 0) < $this->minIntervalMs() - self::SPACING_TOLERANCE_MS) {
                return response()->json(['error' => 'too soon'], 429);
            }
            $slots[$slot] = $now;
            Cache::put('aman:slots', $slots, 60);
            Cache::put('aman:last', $now, 60);
        } finally {
            $gate->release();
        }

        try {
            if ($this->analyzeProvider() === 'muse') {
                // Previous frame (optional): in memory for this request only, never stored.
                $previous = (string) $request->input('previousBase64', '');
                $previous = str_starts_with($previous, '/9j/') && strlen($previous) <= self::MAX_BASE64_BYTES ? $previous : null;
                $started = microtime(true);
                $analysis = $this->museAnalyze((string) $this->metaKey(), $image, $previous);
                $upstreamMs = (int) round((microtime(true) - $started) * 1000);
                if (!$analysis) {
                    return response()->json(['error' => 'muse failed', 'museError' => $this->museError], 502);
                }
                return response()->json(['analysis' => $analysis, 'upstreamMs' => $upstreamMs, 'mock' => false]);
            }
            $endpoint = rtrim((string) $this->setting('endpoint'), '/');
            $started = microtime(true);
            $response = Http::withHeaders(['Ocp-Apim-Subscription-Key' => (string) $this->setting('key')])
                ->withBody($bytes, 'application/octet-stream')
                ->timeout(6)
                ->post("$endpoint/vision/v3.2/analyze?visualFeatures=Description,Objects,Tags&language=en");
            $upstreamMs = (int) round((microtime(true) - $started) * 1000);

            if (!$response->successful()) {
                // Azure 429 = quota; reported as 503 so the app treats it as a failure, not "busy".
                $status = $response->status() === 429 ? 503 : 502;
                return response()->json(['error' => 'azure ' . $response->status()], $status);
            }

            $result = $this->toAnalysis($response->json() ?? [], Cache::get('aman:previous'), $now);
            Cache::put('aman:previous', $result['persons'], 30);
            return response()->json(['analysis' => $result['analysis'], 'upstreamMs' => $upstreamMs, 'mock' => false]);
        } catch (\Throwable $e) {
            return response()->json(['error' => 'upstream failed'], 502);
        } finally {
            $this->freeSlot($slot);
        }
    }

    /**
     * "What's in front of me?" on request: one fresh frame -> one short sentence (EN and/or AR).
     * Muse Spark (Meta Model API) when META_MODEL_API_KEY is set, otherwise the Azure caption.
     * Not a safety line: warnings stay fixed templates in the app. Frame kept in memory only.
     *   POST /api/aman/awareness/describe {imageBase64, lang: en|ar|both}
     *   -> {en, ar|null, provider, upstreamMs}
     */
    public function describe(Request $request): JsonResponse
    {
        if (!$this->authorized($request)) {
            return response()->json(['error' => 'unauthorized'], 401);
        }
        $image = (string) $request->input('imageBase64', '');
        if (!str_starts_with($image, '/9j/') || strlen($image) > self::MAX_BASE64_BYTES) {
            return response()->json(['error' => 'imageBase64 must be a JPEG under 300 KB'], 400);
        }
        $lang = in_array($request->input('lang'), ['en', 'ar', 'both'], true) ? $request->input('lang') : 'en';
        // On request only, so a simple cap per minute is enough to protect the bill.
        $bucket = 'aman:describe:' . intdiv(time(), 60);
        Cache::add($bucket, 0, 120);
        if (Cache::increment($bucket) > self::DESCRIBE_PER_MINUTE) {
            return response()->json(['error' => 'busy'], 429);
        }

        $started = microtime(true);
        $metaKey = $this->metaKey();
        if ($metaKey) {
            try {
                $out = $this->museDescribe((string) $metaKey, $image, $lang);
                if ($out) {
                    return response()->json($out + ['provider' => 'muse-spark-1.3', 'upstreamMs' => (int) round((microtime(true) - $started) * 1000)]);
                }
            } catch (\Throwable $e) {
                $this->museError = 'exception: ' . substr($e->getMessage(), 0, 200);
            }
        }
        try {
            $bytes = base64_decode($image, true);
            $endpoint = rtrim((string) $this->setting('endpoint'), '/');
            $response = Http::withHeaders(['Ocp-Apim-Subscription-Key' => (string) $this->setting('key')])
                ->withBody((string) $bytes, 'application/octet-stream')
                ->timeout(6)
                ->post("$endpoint/vision/v3.2/describe?maxCandidates=1&language=en");
            if (!$response->successful()) {
                return response()->json(['error' => 'azure ' . $response->status()], 502);
            }
            $caption = $response->json('description.captions.0.text');
            return response()->json([
                'en' => self::sentence($caption) ?: '',
                'ar' => null,
                'provider' => 'azure-vision-3.2',
                'upstreamMs' => (int) round((microtime(true) - $started) * 1000),
                'museError' => $this->museError,
            ]);
        } catch (\Throwable $e) {
            return response()->json(['error' => 'upstream failed'], 502);
        }
    }

    /**
     * Conversation (25 Nov, P3A): a question about what the camera sees, with the last turns.
     *   POST /api/aman/awareness/ask
     *   {imageBase64, question, history: [{q, a}] (last 6), lastScene?, lang: en|ar}
     *   -> {answer, provider, upstreamMs}
     * Muse Spark only (Azure cannot answer questions). Safety warnings never come from here.
     */
    public function ask(Request $request): JsonResponse
    {
        if (!$this->authorized($request)) {
            return response()->json(['error' => 'unauthorized'], 401);
        }
        $image = (string) $request->input('imageBase64', '');
        if (!str_starts_with($image, '/9j/') || strlen($image) > self::MAX_BASE64_BYTES) {
            return response()->json(['error' => 'imageBase64 must be a JPEG under 300 KB'], 400);
        }
        $question = mb_substr(trim((string) $request->input('question', '')), 0, 300);
        if ($question === '') {
            return response()->json(['error' => 'question'], 422);
        }
        $lang = $request->input('lang') === 'ar' ? 'ar' : 'en';
        $metaKey = $this->metaKey();
        if (!$metaKey) {
            return response()->json(['error' => 'ask_unavailable'], 503);
        }
        $bucket = 'aman:ask:' . intdiv(time(), 60);
        Cache::add($bucket, 0, 120);
        if (Cache::increment($bucket) > self::DESCRIBE_PER_MINUTE) {
            return response()->json(['error' => 'busy'], 429);
        }

        // Room / surroundings questions get a fuller answer; follow-ups stay short.
        $isRoom = (bool) preg_match('/where am i|describe|what.*(room|place|around)|وين أنا|وصف|حولي/iu', $question);
        $limit = $isRoom ? 'At most 3 short sentences, at most 45 words.' : 'At most 2 short sentences, at most 30 words.';
        $system = 'You are the eyes of a blind user wearing smart glasses with a camera at eye level. '
            . 'Speak like a helpful sighted friend standing next to them: natural, warm, specific. '
            . 'Name things concretely ("a white sofa", "a laptop and two mugs on a wooden desk", "a glass door"), '
            . 'with colour or material when it helps recognise them, never vague words like "some objects" or "items". '
            . 'Give places relative to the user, in order left, ahead, right (clock positions like "at your 2 o\'clock" are fine), '
            . 'with rough distances in metres or steps. Say whether the way ahead looks clear and where doors or openings are. '
            . 'Answer follow-up questions using the CURRENT image and the conversation so far. '
            . 'For "where am I" or "describe the room": first the kind of place, then the main things and where they are. '
            . 'For "what is in front of me": the main thing straight ahead and what is on it. For details: list what is on or in it, and where. '
            . 'Read short text or signs when asked or when clearly important. '
            . 'Never invent objects you cannot see; if the picture is dark, blurry or blocked, say so and suggest turning the head slowly. '
            . 'Never say "image", "photo" or "camera"; talk about the place itself. '
            . 'Never identify anyone; never describe faces, age, gender, race or appearance; say "a person". '
            . 'Do not give safety orders like "stop" (another system does warnings). '
            . $limit . ' Plain text only, no lists, no markdown. '
            . ($lang === 'ar' ? 'Answer in natural Gulf Arabic.' : 'Answer in English.');

        $messages = [['role' => 'system', 'content' => $system]];
        $history = $request->input('history', []);
        if (is_array($history)) {
            foreach (array_slice($history, -6) as $turn) {
                $q = mb_substr(trim((string) ($turn['q'] ?? '')), 0, 300);
                $a = mb_substr(trim((string) ($turn['a'] ?? '')), 0, 400);
                if ($q !== '' && $a !== '') {
                    $messages[] = ['role' => 'user', 'content' => $q];
                    $messages[] = ['role' => 'assistant', 'content' => $a];
                }
            }
        }
        $scene = mb_substr(trim((string) $request->input('lastScene', '')), 0, 300);
        $messages[] = [
            'role' => 'user',
            'content' => [
                ['type' => 'text', 'text' => ($scene !== '' ? "Earlier room description: $scene\n" : '') . "Question: $question"],
                ['type' => 'image_url', 'image_url' => ['url' => 'data:image/jpeg;base64,' . $image]],
            ],
        ];

        $started = microtime(true);
        try {
            $response = Http::withToken((string) $metaKey)
                ->timeout(9)
                ->post(self::MUSE_URL, [
                    'model' => 'muse-spark-1.3',
                    'reasoning_effort' => 'minimal',
                    'max_completion_tokens' => 400,
                    'messages' => $messages,
                ]);
        } catch (\Throwable $e) {
            return response()->json(['error' => 'upstream failed'], 502);
        }
        if (!$response->successful()) {
            return response()->json(['error' => 'muse ' . $response->status()], 502);
        }
        $answer = trim(preg_replace('/\s+/u', ' ', (string) $response->json('choices.0.message.content')));
        $answer = trim($answer, " \t\n\r\"*");
        if ($answer === '') {
            return response()->json(['error' => 'empty answer'], 502);
        }
        $words = preg_split('/\s+/u', $answer);
        if (count($words) > 55) {
            $answer = implode(' ', array_slice($words, 0, 55)) . '.';
        }
        return response()->json([
            'answer' => $answer,
            'provider' => 'muse-spark-1.3',
            'upstreamMs' => (int) round((microtime(true) - $started) * 1000),
        ]);
    }

    // Muse Spark, shortest reasoning, strict JSON. Returns null if the answer is unusable.
    private function museDescribe(string $key, string $image, string $lang): ?array
    {
        $keys = $lang === 'both' ? '{"en":"...","ar":"..."}' : ($lang === 'ar' ? '{"ar":"..."}' : '{"en":"..."}');
        $prompt = 'You describe the view for a blind person wearing a camera at eye level. '
            . 'In one or two short sentences (at most 25 words), name the kind of place, then the main things in front of them, concretely '
            . '("a wooden table with a laptop", not "some objects"), and where they are '
            . '(on the left, ahead, on the right). Mention steps, stairs, doors, traffic or obstacles first if visible. '
            . 'Read short important text (signs) if clearly readable. '
            . 'Never identify anyone. Never describe faces, age, gender, race or appearance; just say "a person". '
            . 'Do not give orders or warnings like "stop"; only describe. '
            . 'If the image is too dark or blurry, say so. '
            . 'Arabic, when asked, is natural Gulf Arabic. '
            . 'Reply with JSON only, no other text: ' . $keys;
        $response = Http::withToken($key)
            ->timeout(8)
            ->post(self::MUSE_URL, [
                'model' => 'muse-spark-1.3',
                'reasoning_effort' => 'minimal',
                'max_completion_tokens' => 600,
                'messages' => [[
                    'role' => 'user',
                    'content' => [
                        ['type' => 'text', 'text' => $prompt],
                        ['type' => 'image_url', 'image_url' => ['url' => 'data:image/jpeg;base64,' . $image]],
                    ],
                ]],
            ]);
        if (!$response->successful()) {
            $this->museError = 'HTTP ' . $response->status() . ': ' . substr((string) ($response->json('error.message') ?? $response->body()), 0, 300);
            return null;
        }
        $text = trim((string) $response->json('choices.0.message.content'));
        $this->museError = 'unreadable answer: ' . substr($text, 0, 200);
        $data = self::jsonFrom($text);
        if (!is_array($data)) {
            return null;
        }
        $clip = function ($s) {
            $s = trim((string) $s);
            if ($s === '') return null;
            $words = preg_split('/\s+/u', $s);
            return count($words) > 30 ? implode(' ', array_slice($words, 0, 30)) . '.' : $s;
        };
        $en = $clip($data['en'] ?? null);
        $ar = $clip($data['ar'] ?? null);
        if (!$en && !$ar) {
            return null;
        }
        return ['en' => $en ?? '', 'ar' => $ar];
    }

    // Continuous watching with Muse Spark (AMAN_ANALYZE_PROVIDER=muse). Sends the current frame,
    // plus the one before it when the app has it, so the model can see movement (someone coming
    // closer, waving). Returns the same strict JSON as Azure; the app validates it and turns it
    // into fixed template warnings (the model never writes what is spoken as a warning).
    private function museAnalyze(string $key, string $image, ?string $previous): ?array
    {
        // Direction and distance are NOT taken from the model's words (it mixes up left and right).
        // It reports where the thing is in the picture (x: 0 = left edge, 1 = right edge) and how
        // far it is in metres; geometry() below turns those into left/ahead/right and near/far.
        $prompt = 'You are the eyes of a blind person walking with a camera at chest/eye level, facing forward. '
            . 'The image is NOT mirrored: the left side of the image is the person\'s left. '
            . ($previous ? 'Image 1 is about 1 second before image 2 (now). Use both to judge movement. ' : '')
            . 'Look at the CURRENT image and report only these events: '
            . 'obstacle_ahead (anything they could walk into: wall, table, chair, desk, door, glass, pole, bin, car, '
            . 'a standing person, low branch; also when it is only partly visible at the bottom of the image), '
            . 'stairs (steps up or down, escalator, kerb drop), '
            . 'person_approaching (a person getting closer), waving (a person waving at the camera). '
            . 'For each event give x: the horizontal centre of the thing in the image, from 0.0 (left edge) to 1.0 (right edge); '
            . 'and metres: your best estimate of how far it is from the camera (for example 0.5, 1, 2, 4). '
            . 'Things that fill much of the image or touch its bottom edge are usually within 1.5 metres. '
            . 'confidence: 0 to 1. Use 0.9 when it is clearly visible, lower only when you are really unsure. No event: empty list. '
            . 'scene: what is in front, at most 12 words, with left/ahead/right taken from the image as described. '
            . 'Never identify anyone. Never describe faces, age, gender, race or appearance; say "a person". '
            . 'Reply with JSON only, no other text: '
            . '{"events":[{"type":"obstacle_ahead|stairs|person_approaching|waving","x":0.5,"metres":1.0,"confidence":0.9}],"scene":"..."}';
        $content = [['type' => 'text', 'text' => $prompt]];
        if ($previous) {
            $content[] = ['type' => 'image_url', 'image_url' => ['url' => 'data:image/jpeg;base64,' . $previous]];
        }
        $content[] = ['type' => 'image_url', 'image_url' => ['url' => 'data:image/jpeg;base64,' . $image]];
        $response = Http::withToken($key)
            ->timeout(6)
            ->post(self::MUSE_URL, [
                'model' => 'muse-spark-1.3',
                'reasoning_effort' => 'minimal',
                'max_completion_tokens' => 800,
                'messages' => [['role' => 'user', 'content' => $content]],
            ]);
        if (!$response->successful()) {
            $this->museError = 'HTTP ' . $response->status() . ': ' . substr((string) ($response->json('error.message') ?? $response->body()), 0, 300);
            return null;
        }
        $text = trim((string) $response->json('choices.0.message.content'));
        $this->museError = 'unreadable answer: ' . substr($text, 0, 200);
        $data = self::jsonFrom($text);
        if (!is_array($data) || !is_array($data['events'] ?? null) || !is_string($data['scene'] ?? null)) {
            return null;
        }
        $data['scene'] = self::sentence($data['scene']) ?: 'I could not describe the scene.';
        $events = [];
        foreach ($data['events'] as $event) {
            if (is_array($event)) $events[] = self::geometry($event);
        }
        return ['events' => $events, 'scene' => $data['scene']];
    }

    // Same contract as before ({type, direction, distance, confidence}); direction and distance are
    // computed here from the position in the picture and the estimated metres.
    //  - direction: left third / middle third / right third of the image.
    //  - distance: near = within 2 metres.
    //  - an obstacle in the middle third is "ahead" (in the walking path); a near one at the side is
    //    reported with its side, which the app does not turn into a "Stop" warning.
    private static function geometry(array $event): array
    {
        $x = isset($event['x']) && is_numeric($event['x']) ? max(0.0, min(1.0, (float) $event['x'])) : null;
        $metres = isset($event['metres']) && is_numeric($event['metres']) ? (float) $event['metres'] : null;
        $direction = $x === null ? ($event['direction'] ?? 'ahead') : ($x < 1 / 3 ? 'left' : ($x > 2 / 3 ? 'right' : 'ahead'));
        $distance = $metres === null ? ($event['distance'] ?? 'far') : ($metres <= 2.0 ? 'near' : 'far');
        return [
            'type' => $event['type'] ?? 'none',
            'direction' => in_array($direction, ['left', 'ahead', 'right'], true) ? $direction : 'ahead',
            'distance' => $distance === 'near' ? 'near' : 'far',
            'confidence' => is_numeric($event['confidence'] ?? null) ? (float) $event['confidence'] : 0.0,
        ];
    }

    // The JSON object inside the model's answer (tolerates code fences or words around it).
    private static function jsonFrom(string $text): ?array
    {
        $data = json_decode($text, true);
        if (is_array($data)) return $data;
        $start = strpos($text, '{');
        $end = strrpos($text, '}');
        if ($start === false || $end === false || $end <= $start) return null;
        $data = json_decode(substr($text, $start, $end - $start + 1), true);
        return is_array($data) ? $data : null;
    }

    private function metaKey(): ?string
    {
        return config('services.aman.meta_key') ?: env('META_MODEL_API_KEY');
    }

    // 'muse' only when chosen in .env AND a Meta key is set; otherwise Azure.
    private function analyzeProvider(): string
    {
        $chosen = strtolower((string) (config('services.aman.analyze_provider') ?: env('AMAN_ANALYZE_PROVIDER', 'azure')));
        return $chosen === 'muse' && $this->metaKey() ? 'muse' : 'azure';
    }

    private function freeSlot(string $slot): void
    {
        $gate = Cache::lock('aman:gate', 5);
        try {
            $gate->block(2);
            $slots = (array) Cache::get('aman:slots', []);
            unset($slots[$slot]);
            Cache::put('aman:slots', $slots, 60);
        } catch (\Throwable $e) {
            // Not freed now; it expires after SLOT_MAX_AGE_MS.
        } finally {
            $gate->release();
        }
    }

    private static function direction(array $box, float $width): string
    {
        $center = ($box['x'] + $box['w'] / 2) / $width;
        if ($center < 1 / 3) return 'left';
        if ($center > 2 / 3) return 'right';
        return 'ahead';
    }

    private static function isPerson(?array $object): bool
    {
        for ($o = $object; $o; $o = $o['parent'] ?? null) {
            if (($o['object'] ?? null) === 'person') return true;
        }
        return false;
    }

    private static function sentence(?string $text): string
    {
        $t = trim((string) $text);
        if ($t === '') return '';
        $t = strtoupper($t[0]) . substr($t, 1);
        return preg_match('/[.!?]$/', $t) ? $t : "$t.";
    }

    private function toAnalysis(array $r, ?array $previous, int $now): array
    {
        $width = ($r['metadata']['width'] ?? 0) ?: 1;
        $height = ($r['metadata']['height'] ?? 0) ?: 1;
        $objects = is_array($r['objects'] ?? null) ? $r['objects'] : [];
        $tags = is_array($r['tags'] ?? null) ? $r['tags'] : [];
        $caption = $r['description']['captions'][0] ?? null;
        $events = [];
        $waving = '/\bwav(e|es|ing)\b/i';

        $persons = [];
        foreach ($objects as $o) {
            if (!self::isPerson($o)) continue;
            $box = $o['rectangle'];
            $persons[] = [
                'area' => ($box['w'] * $box['h']) / ($width * $height),
                'heightRatio' => $box['h'] / $height,
                'direction' => self::direction($box, $width),
                'confidence' => $o['confidence'] ?? 0.5,
            ];
        }
        usort($persons, fn ($a, $b) => $b['area'] <=> $a['area']);
        $main = $persons[0] ?? null;
        $distance = fn ($p) => $p['heightRatio'] >= self::NEAR_HEIGHT ? 'near' : 'far';

        // Waving: only when Azure itself describes it.
        $wavingTag = null;
        foreach ($tags as $t) {
            if (preg_match($waving, (string) ($t['name'] ?? ''))) { $wavingTag = $t; break; }
        }
        $wavingCaption = $caption && preg_match($waving, (string) ($caption['text'] ?? '')) ? $caption : null;
        if ($main && ($wavingTag || $wavingCaption)) {
            $events[] = [
                'type' => 'waving',
                'direction' => $main['direction'],
                'distance' => $distance($main),
                'confidence' => max($wavingTag['confidence'] ?? 0, $wavingCaption['confidence'] ?? 0),
            ];
        }

        // Approaching: the largest person grew noticeably since the previous frame, same side.
        $before = null;
        if ($main && $previous && $now - ($previous['at'] ?? 0) <= self::PREVIOUS_MAX_AGE_MS) {
            foreach ($previous['persons'] ?? [] as $p) {
                if ($p['direction'] === $main['direction']) { $before = $p; break; }
            }
        }
        if ($main && $before && $before['area'] > 0 && $main['area'] / $before['area'] >= self::APPROACH_GROWTH) {
            $events[] = [
                'type' => 'person_approaching',
                'direction' => $main['direction'],
                'distance' => $distance($main),
                'confidence' => min(0.9, $main['confidence']),
            ];
        }

        // Stairs: from tags.
        $stairs = null;
        foreach ($tags as $t) {
            $name = strtolower((string) ($t['name'] ?? ''));
            $conf = $t['confidence'] ?? 0;
            if (in_array($name, self::STAIRS_TAGS, true) && $conf >= self::STAIRS_MIN_CONFIDENCE
                && (!$stairs || $conf > $stairs['confidence'])) {
                $stairs = $t;
            }
        }
        // Azure's caption often says "a staircase ..." when no stairs tag clears the bar.
        $stairsConfidence = $stairs['confidence'] ?? 0;
        if ($caption && preg_match(self::STAIRS_CAPTION, (string) ($caption['text'] ?? ''))) {
            $stairsConfidence = max($stairsConfidence, self::STAIRS_CAPTION_CONFIDENCE);
        }
        if ($stairsConfidence > 0) {
            $events[] = ['type' => 'stairs', 'direction' => 'ahead', 'distance' => 'near', 'confidence' => $stairsConfidence];
        }

        // Obstacle: a large non-person object in the walking path (middle third), or one that
        // fills the view on any side. Very close things often get no box at all, so a
        // "close-up" caption/tag also counts (fixed 0.75: needs 2 frames in a row).
        $obstacle = null;
        foreach ($objects as $o) {
            if (self::isPerson($o)) continue;
            $ratio = $o['rectangle']['h'] / $height;
            $widthRatio = $o['rectangle']['w'] / $width;
            $inPath = (self::direction($o['rectangle'], $width) === 'ahead' && $ratio >= self::OBSTACLE_HEIGHT)
                || $ratio >= self::HUGE_HEIGHT || $widthRatio >= self::HUGE_WIDTH;
            if ($inPath && (!$obstacle || $ratio > $obstacle['ratio'])) {
                $obstacle = ['ratio' => $ratio, 'confidence' => $o['confidence'] ?? 0.5];
            }
        }
        $closeUp = $caption && preg_match(self::CLOSE_UP, (string) ($caption['text'] ?? ''));
        foreach ($tags as $t) {
            if (preg_match(self::CLOSE_UP, (string) ($t['name'] ?? '')) && ($t['confidence'] ?? 0) >= self::CLOSE_UP_TAG_MIN_CONFIDENCE) {
                $closeUp = true;
            }
        }
        if ($obstacle) {
            $events[] = ['type' => 'obstacle_ahead', 'direction' => 'ahead', 'distance' => 'near', 'confidence' => $obstacle['confidence']];
        } elseif ($closeUp) {
            $events[] = ['type' => 'obstacle_ahead', 'direction' => 'ahead', 'distance' => 'near', 'confidence' => self::CLOSE_UP_CONFIDENCE];
        }

        return [
            'analysis' => [
                'events' => $events,
                'scene' => self::sentence($caption['text'] ?? null) ?: 'I could not describe the scene.',
            ],
            'persons' => [
                'at' => $now,
                'persons' => array_map(fn ($p) => ['area' => $p['area'], 'direction' => $p['direction']], $persons),
            ],
        ];
    }
}
