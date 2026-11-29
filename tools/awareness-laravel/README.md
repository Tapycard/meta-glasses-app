# Aman Awareness test proxy on car-wash.tapycard.com (Laravel)

Lets the **test release APK** use Awareness without a PC or USB cable. The app sends each frame
over HTTPS to this Laravel route; the route forwards it to Azure AI Vision and returns the same
JSON as the PC proxy (`tools/awareness-proxy`). The Azure key stays in the server's `.env`.
Frames are handled in memory only: not saved, not logged.

## 1. Upload the controller
File Manager → copy `AmanAwarenessController.php` to `app/Http/Controllers/` on the live site.

## 2. Add the routes
Paste the contents of `routes-snippet.php` (without the first `<?php` line) at the end of
`routes/web.php`.

## 3. Add to the live site's `.env` (never commit it)
```
AZURE_VISION_ENDPOINT=https://tapycomputervision.cognitiveservices.azure.com/
AZURE_VISION_KEY=<new KEY 1 from the Azure portal>
AMAN_TEST_TOKEN=<value of EXPO_PUBLIC_AWARENESS_TOKEN in tapy-app-latest-final/.env.qa>
# Only after upgrading Azure Vision to S1 (Free tier F0 must keep the defaults 3100 and 1):
# AMAN_MIN_INTERVAL_MS=1000
# AMAN_MAX_IN_FLIGHT=2
# "What's in front of me?" with Meta Muse Spark (pay-as-you-go key from dev.meta.ai, starts with LLM_).
# Without it, the answer comes from Azure (English only, translated on the phone).
# META_MODEL_API_KEY=<key from dev.meta.ai>
# Continuous watching with Muse Spark too (default azure). Costs more: ~$4-10 per hour of Awareness.
# AMAN_ANALYZE_PROVIDER=muse
```

Optional, recommended if `php artisan config:cache` is used: add to `config/services.php`
```php
'aman' => [
    'endpoint' => env('AZURE_VISION_ENDPOINT'),
    'key' => env('AZURE_VISION_KEY'),
    'token' => env('AMAN_TEST_TOKEN'),
    'min_interval_ms' => env('AMAN_MIN_INTERVAL_MS'),
    'max_in_flight' => env('AMAN_MAX_IN_FLIGHT'),
    'meta_key' => env('META_MODEL_API_KEY'),
    'analyze_provider' => env('AMAN_ANALYZE_PROVIDER'),
],
```
then run `php artisan config:clear` and `php artisan route:clear` (hPanel → Advanced → SSH, or
Cron job "run once"). Without SSH, delete `bootstrap/cache/config.php` and `routes-*.php` if they exist.

## 4. Check
```
curl -H "X-Aman-Token: <token>" https://car-wash.tapycard.com/api/aman/health
```
Expected: `{"ok":true,"mock":false,"provider":"azure","model":"azure-vision-3.2","minIntervalMs":3100,"maxInFlight":1}`
(with S1 settings: `"minIntervalMs":1000,"maxInFlight":2`).
Without the header: `401 unauthorized`.

## Notes
- One frame per 3.1 s for everyone on the Azure Free tier (20/min, 5,000/month). With S1,
  AMAN_MIN_INTERVAL_MS=1000 and AMAN_MAX_IN_FLIGHT=2: one frame per second, two analysed at the
  same time (Azure takes 1.3-1.9 s each). The app reads both from /health. Extra frames get 429,
  which the app treats as "skip this frame". These limits are shared by everyone using the proxy.
- The token is baked into the test APK, so it is not a real secret. It keeps casual callers off;
  the rate limit protects the Azure quota. Change it (and rebuild the APK) if it leaks.
- Mapping rules are a copy of `tools/awareness-proxy/azure-vision.mjs`; keep them in sync.
- Test only. For production, move this to the Tapy backend behind the user's login.

---

# Glasses video call (Agora)

The blind user taps **Video call family** (Awareness → Glasses live video & call). Every Tapy app
that has the same watch rings (while Tapy is open) and shows the Meta glasses video full screen.
Agora carries the video and sound; this server only hands out short-lived Agora tokens and keeps a
tiny call record in the cache. The App Certificate never goes into the app.

## 1. Create the Agora project (once)
1. Sign up at https://console.agora.io (free: 10,000 minutes a month).
2. **Projects → Create project**, use case "Video call", authentication **Secured mode: APP ID + Token**.
3. Copy the **App ID** and the **Primary Certificate**.

## 2. Upload the files
- `AmanCallController.php` → `app/Http/Controllers/`
- the three files in `agora/` (`AccessToken2.php`, `RtcTokenBuilder2.php`, `Util.php`) → a new folder
  `app/Agora/` (Agora's official token builder, MIT licence: https://github.com/AgoraIO/Tools)
- Re-paste `routes-snippet.php` into `routes/web.php` (it now has five `call/...` routes; replace the
  old Aman block, don't add it twice).

## 3. Add to the live site's `.env` (never commit it, never put it in the app)
```
AGORA_APP_ID=<App ID>
AGORA_APP_CERTIFICATE=<Primary Certificate>
```
If `config/services.php` has the `aman` block, add `'app_id' => env('AGORA_APP_ID'),` and
`'certificate' => env('AGORA_APP_CERTIFICATE'),` to it. Then clear the config and route cache as in step 3 above.

## 4. Check
```
curl -X POST -H "X-Aman-Token: <token>" -H "Content-Type: application/json" \
  -d '{"watchId":"test123","callerName":"Test"}' https://car-wash.tapycard.com/api/aman/call/start
```
Expected: `{"ok":true,"callId":"…","appId":"…","channel":"aman_…","uid":1,"token":"007…"}`.
`{"error":"agora_not_configured"}` = the two `.env` lines are missing.
Then end it: `curl -X POST … -d '{"callId":"<callId>"}' …/api/aman/call/end`.

## Auto-answer (family calls the wearer), 19 Nov
`AmanCallController.php` changed: `call/start` takes an optional `"to":"wearer"`, and `call/incoming`
returns `to` for each call. Upload the new file over the old one (no route or .env change). A phone
with "This phone is with the glasses" turned on (Aman settings) answers `to: wearer` calls by itself;
family phones only ring for `to: family` calls (the default, so the old flow works as before).

## Notes (test version)
- Ringing works only while the family member's Tapy app is open (it checks every 4 s). Ringing on a
  locked phone needs a push notification from the Tapy backend: next step.
- Anyone with the test token and a watch id could join a call. For production, move these routes
  to the Tapy backend behind the user's login and check that the user belongs to the watch.
- A call record lasts at most 1 hour; an unanswered call is "missed" after 45 s.
