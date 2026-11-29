// On-device scene description (feasibility test, 12 Nov): a small vision-language model inside
// the app answers "What's in front of me?" with no network and no Azure.
//
// Model: SmolVLM-256M-Instruct (Apache-2.0), Q8_0 GGUF from ggml-org, run by llama.rn (llama.cpp).
// Both files ship inside the APK (android/app/src/main/assets/models). llama.cpp needs real file
// paths, so they are copied once to the app's private storage on first use (~280 MB).
//
// Only the scene sentence comes from this model. Safety warnings stay fixed template lines from
// the event rules, never model text (CLAUDE.md). The photo is deleted right after it is described.
import * as FileSystem from 'expo-file-system';
import { initLlama, type LlamaContext } from 'llama.rn';

const MODEL_FILES = {
  model: { name: 'SmolVLM-256M-Instruct-Q8_0.gguf', bytes: 175054528 },
  mmproj: { name: 'mmproj-SmolVLM-256M-Instruct-Q8_0.gguf', bytes: 103769856 },
};
const DIR = `${FileSystem.documentDirectory}scene-model/`;

// Short, factual, safety-minded; no faces or identities (CLAUDE.md: never describe faces).
const PROMPT =
  'You help a blind person walking. In one short sentence of at most 12 words, say what is in front of the camera. ' +
  'Mention obstacles, doors, stairs or people if present. Do not describe faces.';

export type SceneModelStatus = 'idle' | 'copying' | 'loading' | 'ready' | 'error';
export type SceneResult = { text: string; totalMs: number; imageAndPromptMs: number; generateMs: number; tokens: number };

let context: LlamaContext | null = null;
let loading: Promise<void> | null = null;

const toPath = (uri: string) => uri.replace(/^file:\/\//, '');

async function ensureFile(file: { name: string; bytes: number }): Promise<string> {
  const target = DIR + file.name;
  const info = await FileSystem.getInfoAsync(target);
  if (info.exists && !info.isDirectory && info.size === file.bytes) return target;
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => {});
  await FileSystem.deleteAsync(target, { idempotent: true });
  await FileSystem.copyAsync({ from: `asset:///models/${file.name}`, to: target });
  return target;
}

export function sceneModelReady() {
  return context !== null;
}

// Copies (first time only) and loads the model. Safe to call more than once.
export function loadSceneModel(onStatus: (status: SceneModelStatus, detail?: string) => void): Promise<void> {
  if (context) {
    onStatus('ready');
    return Promise.resolve();
  }
  if (loading) return loading;
  loading = (async () => {
    try {
      onStatus('copying');
      const model = await ensureFile(MODEL_FILES.model);
      const mmproj = await ensureFile(MODEL_FILES.mmproj);
      onStatus('loading');
      const started = Date.now();
      const ctx = await initLlama({
        model: toPath(model),
        n_ctx: 2048,
        n_threads: 4,
        n_gpu_layers: 0, // the A32's Mali GPU is not supported by llama.cpp's OpenCL backend
        ctx_shift: false, // required for image input
        use_mlock: false,
      });
      const ok = await ctx.initMultimodal({ path: toPath(mmproj), use_gpu: false });
      if (!ok) {
        await ctx.release();
        throw new Error('vision part failed to load');
      }
      context = ctx;
      onStatus('ready', `${Date.now() - started} ms`);
    } catch (error: any) {
      onStatus('error', String(error?.message ?? error));
      throw error;
    } finally {
      loading = null;
    }
  })();
  return loading;
}

// Describes one JPEG file (file:// URI) in one short English sentence.
export async function describeImage(imageUri: string): Promise<SceneResult> {
  if (!context) throw new Error('scene model not loaded');
  const started = Date.now();
  const result = await context.completion({
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: PROMPT },
          { type: 'image_url', image_url: { url: imageUri } },
        ],
      },
    ],
    n_predict: 32,
    temperature: 0.1,
    stop: ['\n', '<end_of_utterance>'],
  });
  const text = result.text.trim().replace(/\s+/g, ' ');
  // Clear the conversation so every picture is described on its own.
  await context.clearCache(false).catch(() => {});
  return {
    text: text || "I'm not sure.",
    totalMs: Date.now() - started,
    imageAndPromptMs: Math.round(result.timings?.prompt_ms ?? 0),
    generateMs: Math.round(result.timings?.predicted_ms ?? 0),
    tokens: result.timings?.predicted_n ?? 0,
  };
}

export async function releaseSceneModel() {
  const ctx = context;
  context = null;
  await ctx?.release().catch(() => {});
}
