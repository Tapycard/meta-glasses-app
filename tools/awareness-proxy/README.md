# Aman Awareness dev proxy

Keeps API keys off the phone. The app sends one JPEG frame; the proxy calls the vision service and
returns `{ events, scene }` in the format the app expects.

- Listens on `127.0.0.1:8787` only. The phone reaches it over USB through `adb reverse`.
- Frames are held in memory for one request. They are never logged or written to disk.
- One request at a time; a second concurrent request gets HTTP 429 (the app skips that frame).

## Providers

| Provider | Selected when | Notes |
|---|---|---|
| `azure` | `AZURE_VISION_KEY` is set (or `PROVIDER=azure`) | Azure AI Vision **Image Analysis v3.2** (Description, Objects, Tags). v3.2 because 4.0 isn't offered in UAE North. Free tier: 20 calls/min, 5,000/month, so frames are spaced ≥ 3.1 s (`AZURE_MIN_INTERVAL_MS`). The app reads this from `/health` and slows its camera. |
| `meta` | `MODEL_API_KEY` is set | Meta Model API `muse-spark-1.3`, strict JSON. Refuses `*-contributor` models. |
| `mock` | `AWARENESS_MOCK=1` | Canned results, no network. Shown as MOCK in the app. |

How Azure results become events (see `azure-vision.mjs`, unit-tested):

- **scene**: Azure's caption (English only).
- **obstacle_ahead**: a non-person object in the middle third that is ≥ 45% of the frame height.
- **stairs**: tag `stairs`/`staircase`/`steps`… with confidence ≥ 0.6.
- **person_approaching**: the largest person's box grew ≥ 25% since the previous frame (≤ 5 s ago).
- **waving**: only if Azure's caption or tags mention waving. Azure has no gesture detection, so this is unreliable.
- **distance**: near when the box covers ≥ 50% of the frame height.

## Run (PowerShell)

```powershell
# Azure (your "Tapycomputervision" resource): Azure portal > resource > Keys and Endpoint
$env:AZURE_VISION_ENDPOINT = "https://tapycomputervision.cognitiveservices.azure.com/"
$env:AZURE_VISION_KEY = "<KEY 1>"        # this window only; never commit it
npm run awareness:proxy
adb reverse tcp:8787 tcp:8787              # once per USB connection
```

Meta instead: `$env:MODEL_API_KEY = "LLM_..."`. No keys: `$env:AWARENESS_MOCK = "1"`.

## Latency test

Put photos in `tools/awareness-proxy/test-frames/` named after what they show
(`box-1.jpg`, `stairs-1.jpg`, `waving-1.jpg`, `approaching-1.jpg`, `empty-1.jpg`, ...), then with the
proxy running: `npm run awareness:measure`. It respects the provider's frame spacing.

## Tests

`node --test tools/awareness-proxy/*.test.mjs`

## Endpoints

- `GET /health` → `{ ok, mock, provider, model, minIntervalMs }`
- `POST /awareness/analyze` `{ imageBase64 }` → `{ analysis, upstreamMs, usage, provider, model }`
