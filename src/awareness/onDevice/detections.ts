// On-device awareness (feasibility test): turns the phone's own object detector output into the
// same FrameAnalysis the cloud returns, so the existing event rules (eventEngine) decide what is
// spoken. Pure functions; parseDetections and rotationFor also run inside the camera's frame
// processor, hence the 'worklet' directives.
//
// Model: EfficientDet-Lite0 (COCO, 320x320 RGB uint8, built-in post-processing). Its outputs are
// boxes [N*4] (ymin, xmin, ymax, xmax, 0..1), classes [N], scores [N] and count [1].
import type { Direction, FrameAnalysis, FrameEvent } from '../types.ts';

export type Box = { top: number; left: number; bottom: number; right: number }; // 0..1, upright image
export type Detection = { label: string; score: number; box: Box };
export type Rotation = '0deg' | '90deg' | '180deg' | '270deg';

export const MODEL_INPUT_SIZE = 320;
export const MIN_SCORE = 0.4; // detections below this are ignored entirely

// Same geometry as the Azure mapping (tools/awareness-proxy/azure-vision.mjs).
const NEAR_HEIGHT = 0.5;
const OBSTACLE_HEIGHT = 0.45;
const HUGE_HEIGHT = 0.7;
const HUGE_WIDTH = 0.6;
// Close furniture (table, desk) often shows as a wide box touching the bottom of the view.
const AT_FEET_BOTTOM = 0.9;
const AT_FEET_WIDTH = 0.3;
const APPROACH_GROWTH = 1.25;
// Frames arrive many times a second, so "approaching" compares with the person ~1 s ago.
const APPROACH_MIN_GAP_MS = 600;
const APPROACH_MAX_GAP_MS = 2000;
const HISTORY_MS = 2500;

// Rotation that makes a camera frame upright for the model. Frame.orientation says how the
// frame is turned relative to the screen; the resize plugin rotates clockwise.
export function rotationFor(orientation: string): Rotation {
  'worklet';
  switch (orientation) {
    case 'landscape-left':
      return '90deg';
    case 'landscape-right':
      return '270deg';
    case 'portrait-upside-down':
      return '180deg';
    default:
      return '0deg';
  }
}

// Reads the four model outputs. Identifies them by shape rather than trusting their order:
// boxes has 4 values per detection, count has one value, classes are whole numbers.
// minScore is passed in (not a default): worklets can't see this module's constants.
export function parseDetections(outputs: ArrayLike<number>[], labels: string[], minScore: number): Detection[] {
  'worklet';
  let boxes: ArrayLike<number> | null = null;
  let count = -1;
  const perDetection: ArrayLike<number>[] = [];
  for (let i = 0; i < outputs.length; i++) {
    const o = outputs[i];
    if (o.length === 1) count = o[0];
    else perDetection.push(o);
  }
  for (let i = 0; i < perDetection.length; i++) {
    if (boxes === null || perDetection[i].length > boxes.length) boxes = perDetection[i];
  }
  const rest: ArrayLike<number>[] = [];
  for (let i = 0; i < perDetection.length; i++) if (perDetection[i] !== boxes) rest.push(perDetection[i]);
  if (boxes === null || rest.length < 2) return [];
  const wholeNumbers = (a: ArrayLike<number>) => {
    for (let i = 0; i < Math.min(a.length, 5); i++) if (a[i] !== Math.round(a[i])) return false;
    return true;
  };
  const classes = wholeNumbers(rest[0]) && !wholeNumbers(rest[1]) ? rest[0] : rest[1];
  const scores = classes === rest[0] ? rest[1] : rest[0];
  const n = Math.min(count >= 0 ? count : scores.length, scores.length, Math.floor(boxes.length / 4));
  const result: Detection[] = [];
  for (let i = 0; i < n; i++) {
    const score = scores[i];
    if (!(score >= minScore)) continue;
    const label = labels[Math.round(classes[i])] ?? '???';
    if (label === '???') continue;
    const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
    result.push({
      label,
      score,
      box: {
        top: clamp(boxes[i * 4]),
        left: clamp(boxes[i * 4 + 1]),
        bottom: clamp(boxes[i * 4 + 2]),
        right: clamp(boxes[i * 4 + 3]),
      },
    });
  }
  return result;
}

function direction(box: Box): Direction {
  const center = (box.left + box.right) / 2;
  if (center < 1 / 3) return 'left';
  if (center > 2 / 3) return 'right';
  return 'ahead';
}

type PersonSnapshot = { area: number; direction: Direction };
export type PersonHistory = { at: number; persons: PersonSnapshot[] }[];

export function detectionsToAnalysis(
  detections: Detection[],
  history: PersonHistory,
  now: number,
): { analysis: FrameAnalysis; history: PersonHistory } {
  const events: FrameEvent[] = [];
  const height = (d: Detection) => d.box.bottom - d.box.top;
  const width = (d: Detection) => d.box.right - d.box.left;

  const persons = detections
    .filter((d) => d.label === 'person')
    .map((d) => ({ d, area: height(d) * width(d), direction: direction(d.box) }))
    .sort((a, b) => b.area - a.area);
  const main = persons[0];

  // Approaching: the largest person grew noticeably compared with about a second ago, same side.
  if (main) {
    const before = history
      .filter((h) => now - h.at >= APPROACH_MIN_GAP_MS && now - h.at <= APPROACH_MAX_GAP_MS)
      .sort((a, b) => b.at - a.at)[0]
      ?.persons.find((p) => p.direction === main.direction);
    if (before && before.area > 0 && main.area / before.area >= APPROACH_GROWTH) {
      events.push({
        type: 'person_approaching',
        direction: main.direction,
        distance: height(main.d) >= NEAR_HEIGHT ? 'near' : 'far',
        confidence: Math.min(0.9, main.d.score),
      });
    }
  }

  // Obstacle: a large non-person object in the walking path (middle third), or one that fills
  // the view on any side.
  const obstacle = detections
    .filter((d) => d.label !== 'person')
    .filter(
      (d) =>
        (direction(d.box) === 'ahead' && height(d) >= OBSTACLE_HEIGHT) ||
        (direction(d.box) === 'ahead' && d.box.bottom >= AT_FEET_BOTTOM && width(d) >= AT_FEET_WIDTH) ||
        height(d) >= HUGE_HEIGHT ||
        width(d) >= HUGE_WIDTH,
    )
    .sort((a, b) => height(b) - height(a))[0];
  if (obstacle) {
    events.push({ type: 'obstacle_ahead', direction: 'ahead', distance: 'near', confidence: obstacle.score });
  }

  const nextHistory = [
    ...history.filter((h) => now - h.at <= HISTORY_MS),
    { at: now, persons: persons.map((p) => ({ area: p.area, direction: p.direction })) },
  ];
  // The detector has no scene sentence; "What's in front of me?" stays on the cloud.
  return { analysis: { events, scene: '' }, history: nextHistory };
}
