<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

/**
 * Aman glasses video call (test). The blind user's app calls the family members who share the
 * same Tapy watch; they see the Meta glasses video live and talk back. Media goes through Agora;
 * this controller only issues Agora tokens and keeps a small call record in the cache.
 *
 *   POST /api/aman/call/start     {watchId, callerName, to?}  -> {callId, appId, channel, uid, token}
 *   GET  /api/aman/call/incoming  ?watchIds=a,b          -> {calls:[{callId, watchId, callerName, to, state, startedAt}]}
 *
 * to = 'family' (default): the glasses wearer calls the family; family phones ring.
 * to = 'wearer': a family member calls the glasses wearer; the wearer's phone answers by itself.
 *   POST /api/aman/call/join      {callId}               -> {callId, appId, channel, uid, token}
 *   GET  /api/aman/call/status    ?callId=..             -> {state, joined}
 *   POST /api/aman/call/end       {callId}               -> {ok}
 *
 * The Agora App Certificate lives only in this server's .env. Nothing about the video is stored.
 * Test only: anyone with the test token and a watch id could join. For production, move this to
 * the Tapy backend and check that the user really belongs to the watch's family.
 */
class AmanCallController extends Controller
{
    private const RING_SECONDS = 45;          // unanswered after this = missed
    private const CALL_MAX_SECONDS = 3600;     // a call record (and its tokens) lives at most 1 h
    private const CALLER_UID = 1;

    private function setting(string $key): ?string
    {
        $map = ['token' => 'AMAN_TEST_TOKEN', 'app_id' => 'AGORA_APP_ID', 'certificate' => 'AGORA_APP_CERTIFICATE'];
        return config("services.aman.$key") ?: env($map[$key]);
    }

    private function authorized(Request $request): bool
    {
        $token = $this->setting('token');
        return $token && hash_equals($token, (string) $request->header('X-Aman-Token'));
    }

    private function deny(): JsonResponse
    {
        return response()->json(['ok' => false, 'error' => 'unauthorized'], 401);
    }

    private function validWatchId($value): ?string
    {
        $id = trim((string) $value);
        return preg_match('/^[A-Za-z0-9_-]{3,40}$/', $id) ? $id : null;
    }

    private function load(string $callId): ?array
    {
        if (!preg_match('/^[a-f0-9]{16}$/', $callId)) return null;
        $call = Cache::get("aman:call:$callId");
        if (!$call) return null;
        // Ringing too long = missed.
        if ($call['state'] === 'ringing' && time() - $call['startedAt'] > self::RING_SECONDS) {
            $call['state'] = 'missed';
            $this->save($call);
        }
        return $call;
    }

    private function save(array $call): void
    {
        $ttl = max(60, self::CALL_MAX_SECONDS - (time() - $call['startedAt']));
        Cache::put("aman:call:{$call['callId']}", $call, $ttl);
    }

    // Agora's token builder lives in app/Agora/. Loaded only when a token is needed, so a missing
    // file gives a clear JSON error instead of a 500 on every call route.
    private function loadAgora(): ?string
    {
        foreach (['Util.php', 'AccessToken2.php', 'RtcTokenBuilder2.php'] as $file) {
            if (!is_file(app_path("Agora/$file"))) return "missing app/Agora/$file";
        }
        require_once app_path('Agora/RtcTokenBuilder2.php');
        return null;
    }

    private function credentials(array $call, int $uid): ?array
    {
        $appId = $this->setting('app_id');
        $certificate = $this->setting('certificate');
        if (!$appId || !$certificate) return null;
        if ($missing = $this->loadAgora()) abort(response()->json(['ok' => false, 'error' => $missing], 500));
        $token = \RtcTokenBuilder2::buildTokenWithUid(
            $appId, $certificate, $call['channel'], $uid, \RtcTokenBuilder2::ROLE_PUBLISHER, self::CALL_MAX_SECONDS, self::CALL_MAX_SECONDS
        );
        return ['callId' => $call['callId'], 'appId' => $appId, 'channel' => $call['channel'], 'uid' => $uid, 'token' => $token];
    }

    public function start(Request $request): JsonResponse
    {
        if (!$this->authorized($request)) return $this->deny();
        $watchId = $this->validWatchId($request->input('watchId'));
        if (!$watchId) return response()->json(['ok' => false, 'error' => 'watchId'], 422);
        $callerName = mb_substr(trim((string) $request->input('callerName', '')), 0, 40) ?: 'Family member';
        $to = $request->input('to') === 'wearer' ? 'wearer' : 'family';

        // One call per watch: a new call replaces an older one.
        $old = Cache::get("aman:watch:$watchId");
        if ($old && ($previous = $this->load($old)) && in_array($previous['state'], ['ringing', 'active'], true)) {
            $previous['state'] = 'ended';
            $this->save($previous);
        }

        $callId = bin2hex(random_bytes(8));
        $call = [
            'callId' => $callId,
            'watchId' => $watchId,
            'callerName' => $callerName,
            'to' => $to,
            'channel' => "aman_$callId",
            'state' => 'ringing',
            'startedAt' => time(),
            'joined' => 0,
        ];
        $credentials = $this->credentials($call, self::CALLER_UID);
        if (!$credentials) return response()->json(['ok' => false, 'error' => 'agora_not_configured'], 503);
        $this->save($call);
        Cache::put("aman:watch:$watchId", $callId, self::CALL_MAX_SECONDS);
        return response()->json(['ok' => true] + $credentials);
    }

    public function incoming(Request $request): JsonResponse
    {
        if (!$this->authorized($request)) return $this->deny();
        $ids = array_slice(array_filter(array_map(fn ($id) => $this->validWatchId($id), explode(',', (string) $request->query('watchIds', '')))), 0, 20);
        $calls = [];
        foreach ($ids as $watchId) {
            $callId = Cache::get("aman:watch:$watchId");
            $call = $callId ? $this->load($callId) : null;
            if ($call && in_array($call['state'], ['ringing', 'active'], true)) {
                $calls[] = array_intersect_key($call, array_flip(['callId', 'watchId', 'callerName', 'to', 'state', 'startedAt'])) + ['to' => 'family'];
            }
        }
        return response()->json(['ok' => true, 'calls' => $calls]);
    }

    public function join(Request $request): JsonResponse
    {
        if (!$this->authorized($request)) return $this->deny();
        $call = $this->load((string) $request->input('callId'));
        if (!$call || !in_array($call['state'], ['ringing', 'active'], true)) {
            return response()->json(['ok' => false, 'error' => 'call_over', 'state' => $call['state'] ?? 'unknown'], 410);
        }
        $call['state'] = 'active';
        $call['joined'] = ($call['joined'] ?? 0) + 1;
        $this->save($call);
        $credentials = $this->credentials($call, random_int(1000, 2000000000));
        if (!$credentials) return response()->json(['ok' => false, 'error' => 'agora_not_configured'], 503);
        return response()->json(['ok' => true] + $credentials);
    }

    public function status(Request $request): JsonResponse
    {
        if (!$this->authorized($request)) return $this->deny();
        $call = $this->load((string) $request->query('callId'));
        if (!$call) return response()->json(['ok' => true, 'state' => 'ended', 'joined' => 0]);
        return response()->json(['ok' => true, 'state' => $call['state'], 'joined' => $call['joined'] ?? 0]);
    }

    public function end(Request $request): JsonResponse
    {
        if (!$this->authorized($request)) return $this->deny();
        $call = $this->load((string) $request->input('callId'));
        if ($call && in_array($call['state'], ['ringing', 'active'], true)) {
            $call['state'] = 'ended';
            $this->save($call);
        }
        return response()->json(['ok' => true]);
    }
}
