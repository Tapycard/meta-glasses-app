// The prompt and JSON schema live on the proxy, not in the app, so the app can only ask
// "analyze this frame" and cannot be used as a general relay to the model.

export const EVENT_TYPES = ['waving', 'person_approaching', 'obstacle_ahead', 'stairs', 'none'];
export const DIRECTIONS = ['left', 'ahead', 'right'];
export const DISTANCES = ['near', 'far'];

export const SYSTEM_PROMPT = `You are the vision module of a walking-awareness prototype for a blind user.
The image comes from a forward-facing camera at chest height.
Report only these events:
- waving: a person waving a hand toward the camera.
- person_approaching: a person walking toward the camera.
- obstacle_ahead: an object in the walking path (box, chair, bin, pole, closed door, wall).
- stairs: steps going up or down ahead.
direction: left, ahead or right, by image thirds.
distance: near means within about 2 metres; far means further.
confidence: a number from 0 to 1 for how sure you are.
If nothing applies, return exactly one event with type "none", direction "ahead", distance "far".
Never identify anyone. Never describe faces, age, gender, ethnicity or clothing; say "a person".
scene: at most 12 plain words describing what is in front, for someone who cannot see.
Output JSON only.`;

export const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    events: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: EVENT_TYPES },
          direction: { type: 'string', enum: DIRECTIONS },
          distance: { type: 'string', enum: DISTANCES },
          confidence: { type: 'number' },
        },
        required: ['type', 'direction', 'distance', 'confidence'],
        additionalProperties: false,
      },
    },
    scene: { type: 'string' },
  },
  required: ['events', 'scene'],
  additionalProperties: false,
};

// Chat Completions request body (https://dev.meta.ai/docs/image-understanding,
// /docs/structured-output, /docs/reasoning).
export function buildRequest(model, jpegBase64) {
  return {
    model,
    reasoning_effort: 'minimal',
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Analyze this frame.' },
          { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${jpegBase64}` } },
        ],
      },
    ],
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'awareness_frame', strict: true, schema: RESPONSE_SCHEMA },
    },
  };
}
