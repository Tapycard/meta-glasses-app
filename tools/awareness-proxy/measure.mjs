// Latency test: sends every JPEG/PNG in a folder through the running proxy, the same way the app
// does (longest side 512 px, JPEG quality 60), and prints a per-frame report plus p50/p90.
//
//   node tools/awareness-proxy/measure.mjs tools/awareness-proxy/test-frames
//
// Name files after what they show (e.g. box-1.jpg, stairs-2.jpg, waving-1.jpg) so the report
// can be checked by eye. Images are read from disk only to resize them; nothing is written.
import { readdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parseAnalysis } from '../../src/awareness/parseAnalysis.ts';

const require = createRequire(import.meta.url);
const Jimp = require('jimp-compact'); // ships with the Expo CLI
const PROXY = process.env.PROXY_URL ?? 'http://127.0.0.1:8787';
const PRICE_IN = 1.25 / 1e6; // muse-spark-1.3 standard, USD per token (dev.meta.ai pricing page)
const PRICE_OUT = 4.25 / 1e6;

const dir = process.argv[2];
if (!dir) {
  console.error('Usage: node tools/awareness-proxy/measure.mjs <folder of test photos>');
  process.exit(1);
}

async function toAnalysisJpeg(file) {
  const image = await Jimp.read(await readFile(file));
  const { width, height } = image.bitmap;
  if (Math.max(width, height) > 512) image.scale(512 / Math.max(width, height));
  image.quality(60);
  const buffer = await image.getBufferAsync(Jimp.MIME_JPEG);
  return { base64: buffer.toString('base64'), kb: Math.round(buffer.length / 1024), size: `${image.bitmap.width}x${image.bitmap.height}` };
}

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

const health = await fetch(`${PROXY}/health`).then((r) => r.json()).catch(() => null);
if (!health?.ok) {
  console.error(`Proxy not reachable at ${PROXY}. Start it first: node tools/awareness-proxy/server.mjs`);
  process.exit(1);
}
console.log(`Proxy: ${health.mock ? 'MOCK (results are canned, latency is fake)' : `${health.provider} / ${health.model}`}\n`);
const spacingMs = health.minIntervalMs ?? 0; // e.g. Azure Free tier: 20 calls/min
let lastSentAt = 0;

const files = (await readdir(dir)).filter((f) => /\.(jpe?g|png)$/i.test(f)).sort();
if (files.length === 0) {
  console.error(`No .jpg/.png files in ${dir}`);
  process.exit(1);
}

const rows = [];
for (const name of files) {
  const frame = await toAnalysisJpeg(path.join(dir, name));
  const wait = lastSentAt + spacingMs + 100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastSentAt = Date.now();
  const started = Date.now();
  const response = await fetch(`${PROXY}/awareness/analyze`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ imageBase64: frame.base64 }),
  });
  const roundTripMs = Date.now() - started;
  const body = await response.json().catch(() => ({}));
  const analysis = response.ok ? parseAnalysis(body.analysis) : null;
  rows.push({ name, roundTripMs, ok: response.ok, valid: !!analysis, usage: body.usage });
  const events = analysis?.events.map((e) => `${e.type}/${e.direction}/${e.distance}@${e.confidence.toFixed(2)}`).join(', ') || '-';
  console.log(`${name}  ${frame.size} ${frame.kb}KB  ${roundTripMs} ms  ${response.ok ? (analysis ? 'valid' : 'INVALID JSON') : `HTTP ${response.status} ${body.error ?? ''}`}`);
  console.log(`   events: ${events}`);
  if (analysis) console.log(`   scene:  ${analysis.scene}`);
}

const times = rows.filter((r) => r.ok).map((r) => r.roundTripMs);
console.log('\nSummary');
console.log(`  frames: ${rows.length}, succeeded: ${times.length}, valid JSON: ${rows.filter((r) => r.valid).length}`);
if (times.length) {
  console.log(`  round trip ms: min ${Math.min(...times)}  p50 ${percentile(times, 50)}  p90 ${percentile(times, 90)}  max ${Math.max(...times)}`);
}
const usages = rows.map((r) => r.usage).filter(Boolean);
if (usages.length) {
  const avgIn = usages.reduce((s, u) => s + (u.prompt_tokens ?? 0), 0) / usages.length;
  const avgOut = usages.reduce((s, u) => s + (u.completion_tokens ?? 0), 0) / usages.length;
  const perFrame = avgIn * PRICE_IN + avgOut * PRICE_OUT;
  console.log(`  tokens/frame: in ${Math.round(avgIn)}, out ${Math.round(avgOut)}`);
  console.log(`  cost: $${perFrame.toFixed(5)}/frame, ~$${(perFrame * (3600_000 / 1750)).toFixed(2)}/hour at one frame per 1.75 s`);
}
