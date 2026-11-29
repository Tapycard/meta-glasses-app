// Aman Awareness dev proxy. Keeps API keys off the phone.
//
//   Azure AI Vision:  $env:AZURE_VISION_ENDPOINT = "https://<name>.cognitiveservices.azure.com/"
//                     $env:AZURE_VISION_KEY = "<key>"; node tools/awareness-proxy/server.mjs
//   Meta Model API:   $env:MODEL_API_KEY = "<key>"; node tools/awareness-proxy/server.mjs
//   Mock (no keys):   $env:AWARENESS_MOCK = "1"; node tools/awareness-proxy/server.mjs
//   then:             adb reverse tcp:8787 tcp:8787
//
// Listens on 127.0.0.1 only; the phone reaches it over USB through adb reverse.
// Frames are held in memory for the duration of one request and never logged or written.
import http from 'node:http';
import { buildRequest } from './prompt.mjs';
import { analyzeWithAzure, resetAzureState } from './azure-vision.mjs';

const PORT = Number(process.env.PORT ?? 8787);
const HOST = '127.0.0.1';
const UPSTREAM_TIMEOUT_MS = 15_000;
const MAX_BODY_BYTES = 400_000; // a 512 px JPEG at quality 0.6 is ~30-60 KB

const MOCK = process.env.AWARENESS_MOCK === '1';
const PROVIDER = MOCK ? 'mock' : (process.env.PROVIDER ?? (process.env.AZURE_VISION_KEY ? 'azure' : 'meta'));

// Meta Model API
const META_MODEL = process.env.MODEL ?? 'muse-spark-1.3';
const META_BASE = process.env.MODEL_API_BASE ?? 'https://api.meta.ai/v1';
const META_KEY = process.env.MODEL_API_KEY;

// Azure AI Vision. The Free (F0) tier allows 20 calls/min and 5,000/month, so frames are spaced
// at least 3.1 s apart by default; the app reads this from /health and slows its camera.
const AZURE_ENDPOINT = process.env.AZURE_VISION_ENDPOINT;
const AZURE_KEY = process.env.AZURE_VISION_KEY;
const AZURE_MIN_INTERVAL_MS = Number(process.env.AZURE_MIN_INTERVAL_MS ?? 3100);

const MOCK_DELAY_MS = Number(process.env.MOCK_DELAY_MS ?? 1200);
const MIN_INTERVAL_MS = PROVIDER === 'azure' ? AZURE_MIN_INTERVAL_MS : 0;
// Frames analysed at once. Azure F0: 1; S1: AZURE_MAX_IN_FLIGHT=2 with AZURE_MIN_INTERVAL_MS=1000.
const MAX_IN_FLIGHT = Math.max(1, Math.min(3, Number(process.env.AZURE_MAX_IN_FLIGHT ?? 1) || 1));
const SPACING_TOLERANCE_MS = 250; // a frame sent on time may arrive a little early
const MODEL_LABEL = { mock: 'mock', azure: 'azure-vision-3.2', meta: META_MODEL }[PROVIDER];

if (PROVIDER === 'azure' && (!AZURE_ENDPOINT || !AZURE_KEY)) {
  console.error('Set AZURE_VISION_ENDPOINT and AZURE_VISION_KEY in this shell.');
  process.exit(1);
}
if (PROVIDER === 'meta' && !META_KEY) {
  console.error('Set MODEL_API_KEY (Meta), or AZURE_VISION_ENDPOINT + AZURE_VISION_KEY, or AWARENESS_MOCK=1.');
  process.exit(1);
}
if (!MODEL_LABEL) {
  console.error(`Unknown PROVIDER "${PROVIDER}". Use azure, meta or mock.`);
  process.exit(1);
}
// Contributor models let Meta train on the content we send; these frames show real people.
if (PROVIDER === 'meta' && META_MODEL.includes('contributor')) {
  console.error(`Refusing ${META_MODEL}: contributor mode allows training on our camera frames.`);
  process.exit(1);
}

let inFlight = 0;
let lastUpstreamAt = 0;

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('frame too large'), { status: 413 }));
        req.destroy();
      } else {
        chunks.push(chunk);
      }
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const MOCK_RESULTS = [
  { events: [{ type: 'none', direction: 'ahead', distance: 'far', confidence: 0.9 }], scene: 'An empty corridor with a door at the end.' },
  { events: [{ type: 'obstacle_ahead', direction: 'ahead', distance: 'near', confidence: 0.85 }], scene: 'A cardboard box on the floor in the corridor.' },
  { events: [{ type: 'waving', direction: 'left', distance: 'far', confidence: 0.8 }], scene: 'A person on the left waving.' },
];
let mockIndex = 0;

async function analyzeWithMeta(jpegBase64) {
  const response = await fetch(`${META_BASE}/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${META_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify(buildRequest(META_MODEL, jpegBase64)),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  const text = await response.text();
  if (!response.ok) {
    // Upstream error bodies describe the request, not the image; keep them short.
    throw Object.assign(new Error(`upstream ${response.status}: ${text.slice(0, 300)}`), { status: 502 });
  }
  const data = JSON.parse(text);
  const content = data?.choices?.[0]?.message?.content;
  let analysis = null;
  try {
    analysis = JSON.parse(content);
  } catch {
    // Returned as-is; the app treats unparseable output as a failed analysis.
  }
  return { analysis, raw: analysis ? undefined : String(content).slice(0, 300), usage: data?.usage ?? null };
}

async function analyze(jpegBase64) {
  if (PROVIDER === 'mock') {
    await new Promise((r) => setTimeout(r, MOCK_DELAY_MS));
    return { analysis: MOCK_RESULTS[mockIndex++ % MOCK_RESULTS.length], usage: null };
  }
  if (PROVIDER === 'azure') {
    return analyzeWithAzure({ endpoint: AZURE_ENDPOINT, key: AZURE_KEY, jpegBase64, timeoutMs: UPSTREAM_TIMEOUT_MS });
  }
  return analyzeWithMeta(jpegBase64);
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    resetAzureState(); // a new awareness session starts with a health check
    return send(res, 200, { ok: true, mock: MOCK, provider: PROVIDER, model: MODEL_LABEL, minIntervalMs: MIN_INTERVAL_MS, maxInFlight: MAX_IN_FLIGHT });
  }
  if (req.method !== 'POST' || req.url !== '/awareness/analyze') {
    return send(res, 404, { error: 'not found' });
  }
  if (inFlight >= MAX_IN_FLIGHT) return send(res, 429, { error: 'busy' });
  // Stay under the provider's rate limit (Azure Free tier: 20/min).
  if (Date.now() - lastUpstreamAt < MIN_INTERVAL_MS - SPACING_TOLERANCE_MS) return send(res, 429, { error: 'rate limited, slow down' });
  inFlight += 1;
  lastUpstreamAt = Date.now(); // reserve the slot now: the body is read asynchronously
  const started = Date.now();
  try {
    const body = JSON.parse(await readBody(req));
    const image = typeof body?.imageBase64 === 'string' ? body.imageBase64 : '';
    // JPEG base64 starts with "/9j/".
    if (!image.startsWith('/9j/')) return send(res, 400, { error: 'imageBase64 must be a base64 JPEG' });
    const result = await analyze(image);
    const upstreamMs = Date.now() - started;
    console.log(`analyze ${upstreamMs} ms ${result.analysis ? 'ok' : 'invalid-json'}` +
      (result.analysis ? ` events=${result.analysis.events.map((e) => e.type).join(',') || '-'}` : '') +
      (result.usage ? ` tokens in=${result.usage.prompt_tokens} out=${result.usage.completion_tokens}` : ''));
    send(res, 200, { ...result, upstreamMs, mock: MOCK, provider: PROVIDER, model: MODEL_LABEL });
  } catch (error) {
    const status = error.status ?? (error.name === 'TimeoutError' ? 504 : 500);
    console.warn(`analyze failed ${status} after ${Date.now() - started} ms: ${error.message}`);
    send(res, status, { error: error.message });
  } finally {
    inFlight -= 1;
  }
});

server.listen(PORT, HOST, () => {
  const where = PROVIDER === 'azure' ? `Azure AI Vision v3.2 at ${new URL(AZURE_ENDPOINT).host}, >= ${MIN_INTERVAL_MS} ms between frames`
    : PROVIDER === 'mock' ? 'MOCK mode, no API calls' : META_MODEL;
  console.log(`Awareness proxy on http://${HOST}:${PORT} (${where})`);
});
