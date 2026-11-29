// Azure AI Vision (Image Analysis v3.2) provider for the awareness proxy.
//
// v3.2 is used because Image Analysis 4.0 is not offered in UAE North, while v3.2 Analyze
// (Description, Objects, Tags) works in all Azure Vision regions. Captions are English only.
// Docs: https://learn.microsoft.com/azure/ai-services/computer-vision/overview-image-analysis
//
// Azure returns objects/tags/captions, not our events, so this file maps them with simple,
// explainable rules (pure function `toAnalysis`, unit-tested). Limits of this mapping:
// - "waving" is only reported when Azure's caption or tags mention waving (unreliable).
// - "person_approaching" compares the person's box with the previous frame (needs 2 frames).
// - distance is estimated from box height: near when the box covers >= 50% of frame height.
// - very close objects: Azure often draws no box when something fills the view, so a huge box
//   (any side) or a "close-up" caption/tag also counts as an obstacle ahead (added 5 Nov).

const NEAR_HEIGHT = 0.5; // box height / image height
const OBSTACLE_HEIGHT = 0.45; // non-person object in the middle third this tall = obstacle
const APPROACH_GROWTH = 1.25; // person box area grew >= 25% since the previous frame
const PREVIOUS_MAX_AGE_MS = 5000;
const STAIRS_TAGS = new Set(['stairs', 'staircase', 'stairway', 'steps', 'step', 'escalator']);
const STAIRS_MIN_CONFIDENCE = 0.6;
const STAIRS_CAPTION = /\b(stairs?|staircases?|stairways?|steps|escalators?)\b/i;
const STAIRS_CAPTION_CONFIDENCE = 0.75; // caption only: needs 2 frames in a row
const WAVING = /\bwav(e|es|ing)\b/i;
const HUGE_HEIGHT = 0.7; // any non-person object this tall (or this wide) fills the path
const HUGE_WIDTH = 0.6;
const CLOSE_UP = /\bclose[- ]?up\b/i;
const CLOSE_UP_TAG_MIN_CONFIDENCE = 0.6;
const CLOSE_UP_CONFIDENCE = 0.75; // fixed: needs 2 frames in a row (below the 0.85 single-frame bar)

function direction(box, width) {
  const center = (box.x + box.w / 2) / width;
  if (center < 1 / 3) return 'left';
  if (center > 2 / 3) return 'right';
  return 'ahead';
}

function isPerson(object) {
  for (let o = object; o; o = o.parent) if (o.object === 'person') return true;
  return false;
}

function sentence(text) {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return '';
  return trimmed[0].toUpperCase() + trimmed.slice(1) + (/[.!?]$/.test(trimmed) ? '' : '.');
}

// response: Azure v3.2 Analyze JSON. previous: { at, persons:[{area, direction}] } or null.
// Returns { analysis: {events, scene}, persons } where persons feeds the next call.
export function toAnalysis(response, previous, now = Date.now()) {
  const width = response?.metadata?.width || 1;
  const height = response?.metadata?.height || 1;
  const objects = Array.isArray(response?.objects) ? response.objects : [];
  const tags = Array.isArray(response?.tags) ? response.tags : [];
  const caption = response?.description?.captions?.[0];
  const events = [];

  const persons = objects
    .filter(isPerson)
    .map((o) => ({
      area: (o.rectangle.w * o.rectangle.h) / (width * height),
      heightRatio: o.rectangle.h / height,
      direction: direction(o.rectangle, width),
      confidence: o.confidence ?? 0.5,
    }))
    .sort((a, b) => b.area - a.area);
  const main = persons[0];

  // Waving: only when Azure itself describes it.
  const wavingTag = tags.find((t) => WAVING.test(t.name));
  const wavingCaption = caption && WAVING.test(caption.text) ? caption : null;
  if (main && (wavingTag || wavingCaption)) {
    events.push({
      type: 'waving',
      direction: main.direction,
      distance: main.heightRatio >= NEAR_HEIGHT ? 'near' : 'far',
      confidence: Math.max(wavingTag?.confidence ?? 0, wavingCaption?.confidence ?? 0),
    });
  }

  // Approaching: the largest person grew noticeably since the previous frame, same side.
  const fresh = previous && now - previous.at <= PREVIOUS_MAX_AGE_MS;
  const before = fresh ? previous.persons.find((p) => p.direction === main?.direction) : undefined;
  if (main && before && before.area > 0 && main.area / before.area >= APPROACH_GROWTH) {
    events.push({
      type: 'person_approaching',
      direction: main.direction,
      distance: main.heightRatio >= NEAR_HEIGHT ? 'near' : 'far',
      confidence: Math.min(0.9, main.confidence),
    });
  }

  // Stairs: from tags (Azure has no stairs object class we can rely on).
  const stairs = tags
    .filter((t) => STAIRS_TAGS.has(String(t.name).toLowerCase()) && t.confidence >= STAIRS_MIN_CONFIDENCE)
    .sort((a, b) => b.confidence - a.confidence)[0];
  // Azure's caption often says "a staircase ..." when no stairs tag clears the bar.
  let stairsConfidence = stairs?.confidence ?? 0;
  if (caption && STAIRS_CAPTION.test(caption.text)) stairsConfidence = Math.max(stairsConfidence, STAIRS_CAPTION_CONFIDENCE);
  if (stairsConfidence > 0) {
    events.push({ type: 'stairs', direction: 'ahead', distance: 'near', confidence: stairsConfidence });
  }

  // Obstacle: a large non-person object in the walking path (middle third).
  const obstacle = objects
    .filter((o) => !isPerson(o))
    .map((o) => ({
      o,
      heightRatio: o.rectangle.h / height,
      widthRatio: o.rectangle.w / width,
      dir: direction(o.rectangle, width),
    }))
    .filter(
      (c) =>
        (c.dir === 'ahead' && c.heightRatio >= OBSTACLE_HEIGHT) ||
        c.heightRatio >= HUGE_HEIGHT ||
        c.widthRatio >= HUGE_WIDTH,
    )
    .sort((a, b) => b.heightRatio - a.heightRatio)[0];
  const closeUp =
    (caption && CLOSE_UP.test(caption.text)) ||
    tags.some((t) => CLOSE_UP.test(t.name) && t.confidence >= CLOSE_UP_TAG_MIN_CONFIDENCE);
  if (obstacle) {
    events.push({ type: 'obstacle_ahead', direction: 'ahead', distance: 'near', confidence: obstacle.o.confidence ?? 0.5 });
  } else if (closeUp) {
    events.push({ type: 'obstacle_ahead', direction: 'ahead', distance: 'near', confidence: CLOSE_UP_CONFIDENCE });
  }

  return {
    analysis: { events, scene: sentence(caption?.text) || 'I could not describe the scene.' },
    persons: { at: now, persons: persons.map(({ area, direction }) => ({ area, direction })) },
  };
}

let previous = null;

export function resetAzureState() {
  previous = null;
}

// Calls Azure AI Vision v3.2 Analyze with the raw JPEG bytes.
export async function analyzeWithAzure({ endpoint, key, jpegBase64, timeoutMs }) {
  const url = new URL('/vision/v3.2/analyze', endpoint);
  url.searchParams.set('visualFeatures', 'Description,Objects,Tags');
  url.searchParams.set('language', 'en');
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Ocp-Apim-Subscription-Key': key, 'content-type': 'application/octet-stream' },
    body: Buffer.from(jpegBase64, 'base64'),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await response.text();
  if (!response.ok) {
    // 429 = Free tier quota (20/min, 5,000/month). Reported as 503 so the app shows it as a
    // failure instead of treating it like our own "busy, skip this frame" 429.
    // Keep the body short; it never contains the image.
    throw Object.assign(new Error(`azure ${response.status}: ${text.slice(0, 300)}`), {
      status: response.status === 429 ? 503 : 502,
    });
  }
  const result = toAnalysis(JSON.parse(text), previous);
  previous = result.persons;
  return { analysis: result.analysis, usage: null };
}
