// Frame sizing for analysis: capture small, then scale so the longest side is 512 px.
export const ANALYSIS_LONG_SIDE = 512;
const MIN_CAPTURE_SHORT_SIDE = 480;

function parseSize(size: string): { w: number; h: number } | null {
  const match = /^(\d+)x(\d+)$/.exec(size.trim());
  return match ? { w: Number(match[1]), h: Number(match[2]) } : null;
}

// Smallest capture size that still has enough detail, so each photo decodes quickly.
// Returns undefined (camera default) when nothing usable is listed.
export function choosePictureSize(available: string[]): string | undefined {
  let best: { size: string; area: number } | undefined;
  for (const size of available) {
    const parsed = parseSize(size);
    if (!parsed || Math.min(parsed.w, parsed.h) < MIN_CAPTURE_SHORT_SIDE) continue;
    const area = parsed.w * parsed.h;
    if (!best || area < best.area) best = { size, area };
  }
  return best?.size;
}

// Resize argument for expo-image-manipulator: constrain the longest side only.
export function analysisResize(width: number, height: number): { width: number } | { height: number } | null {
  if (Math.max(width, height) <= ANALYSIS_LONG_SIDE) return null;
  return width >= height ? { width: ANALYSIS_LONG_SIDE } : { height: ANALYSIS_LONG_SIDE };
}
