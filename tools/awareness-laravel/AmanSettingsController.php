<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

/**
 * Aman wearer settings, changed from a family phone (added 30 Nov). A blind wearer cannot use the
 * settings screen, so a family member who shares the same Tapy watch sets them; the wearer's phone
 * checks every few seconds, applies them and says so in the glasses.
 *
 *   GET  /api/aman/wearer/settings?watchId=..   -> {record: {settings, updatedAt, updatedBy, voices, appliedAt, seenAt} | null}
 *   POST /api/aman/wearer/settings {watchId, settings: {...partial}, by}  -> {record}
 *   POST /api/aman/wearer/report   {watchId, voices: [{id, lang, label}], appliedAt}  -> {ok}
 *
 * settings: speech (en|ar), voiceEn, voiceAr (voice id or null = automatic), handsFree, autoVideo,
 * watchAlert (booleans). voices: the voices installed on the wearer's phone, so the family can pick one.
 * Kept in the cache without expiry (no database table needed). Test only, like the call routes:
 * anyone with the test token and a watch id could change them. For production, move this to the
 * Tapy backend and check that the user belongs to the watch's family.
 */
class AmanSettingsController extends Controller
{
    private const BOOLEAN_KEYS = ['handsFree', 'autoVideo', 'watchAlert'];
    private const VOICE_KEYS = ['voiceEn', 'voiceAr'];
    private const MAX_VOICES = 80;

    private function authorized(Request $request): bool
    {
        $token = config('services.aman.token') ?: env('AMAN_TEST_TOKEN');
        return $token && hash_equals((string) $token, (string) $request->header('X-Aman-Token'));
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

    private function key(string $watchId): string
    {
        return "aman:wearer-settings:$watchId";
    }

    private function nowMs(): int
    {
        return (int) round(microtime(true) * 1000);
    }

    public function show(Request $request): JsonResponse
    {
        if (!$this->authorized($request)) return $this->deny();
        $watchId = $this->validWatchId($request->query('watchId'));
        if (!$watchId) return response()->json(['ok' => false, 'error' => 'watchId'], 422);
        return response()->json(['ok' => true, 'record' => Cache::get($this->key($watchId))]);
    }

    public function update(Request $request): JsonResponse
    {
        if (!$this->authorized($request)) return $this->deny();
        $watchId = $this->validWatchId($request->input('watchId'));
        if (!$watchId) return response()->json(['ok' => false, 'error' => 'watchId'], 422);
        $in = $request->input('settings');
        if (!is_array($in)) return response()->json(['ok' => false, 'error' => 'settings'], 422);

        $clean = [];
        if (array_key_exists('speech', $in) && in_array($in['speech'], ['en', 'ar'], true)) {
            $clean['speech'] = $in['speech'];
        }
        foreach (self::BOOLEAN_KEYS as $k) {
            if (array_key_exists($k, $in) && is_bool($in[$k])) $clean[$k] = $in[$k];
        }
        foreach (self::VOICE_KEYS as $k) {
            if (!array_key_exists($k, $in)) continue;
            $v = $in[$k];
            if ($v === null) $clean[$k] = null;
            elseif (is_string($v) && strlen($v) <= 120) $clean[$k] = $v;
        }
        if (!$clean) return response()->json(['ok' => false, 'error' => 'nothing to change'], 422);

        $record = Cache::get($this->key($watchId)) ?? ['settings' => [], 'voices' => [], 'appliedAt' => 0, 'seenAt' => 0];
        // The wearer's phone publishes its own settings only if no family change came in meanwhile.
        if ($request->input('source') === 'wearer' && $request->has('ifUpdatedAt')
            && (int) $request->input('ifUpdatedAt') !== (int) ($record['updatedAt'] ?? 0)) {
            return response()->json(['ok' => false, 'error' => 'changed', 'record' => $record], 409);
        }
        $record['settings'] = array_merge($record['settings'] ?? [], $clean);
        $record['updatedAt'] = $this->nowMs();
        $record['updatedBy'] = mb_substr(trim((string) $request->input('by', '')), 0, 40);
        $record['source'] = $request->input('source') === 'wearer' ? 'wearer' : 'family';
        Cache::forever($this->key($watchId), $record);
        return response()->json(['ok' => true, 'record' => $record]);
    }

    public function report(Request $request): JsonResponse
    {
        if (!$this->authorized($request)) return $this->deny();
        $watchId = $this->validWatchId($request->input('watchId'));
        if (!$watchId) return response()->json(['ok' => false, 'error' => 'watchId'], 422);

        $record = Cache::get($this->key($watchId)) ?? ['settings' => [], 'updatedAt' => 0, 'updatedBy' => '', 'voices' => []];
        $voices = $request->input('voices');
        if (is_array($voices)) {
            $list = [];
            foreach (array_slice($voices, 0, self::MAX_VOICES) as $v) {
                if (!is_array($v)) continue;
                $id = (string) ($v['id'] ?? '');
                $lang = (string) ($v['lang'] ?? '');
                if ($id === '' || strlen($id) > 120 || !in_array($lang, ['en', 'ar'], true)) continue;
                $list[] = ['id' => $id, 'lang' => $lang, 'label' => mb_substr((string) ($v['label'] ?? ''), 0, 40)];
            }
            $record['voices'] = $list;
        }
        $applied = (int) $request->input('appliedAt', 0);
        if ($applied > 0) $record['appliedAt'] = min($applied, $record['updatedAt'] ?? $applied);
        $record['seenAt'] = $this->nowMs();
        Cache::forever($this->key($watchId), $record);
        return response()->json(['ok' => true]);
    }
}
