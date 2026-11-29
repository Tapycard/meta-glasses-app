# Tapy Glasses Mode — project brief

## Goal (ONE flow)
A caregiver wearing Meta AI glasses (Ray-Ban Meta Gen 2/3, no display) asks
"Where's <name>?" in English or Gulf Arabic ("وين سارة؟") and hears one short line.
While Glasses Mode is on, SOS / fall / left-safe-zone / watch-removed alerts from the
Tapy watch are spoken on the glasses, with a hands-free next step ("directions" / "call").

## Stack
- Existing app: React Native + Expo (TypeScript). Must move to an Expo dev build (no Expo Go).
- Meta Wearables Device Access Toolkit (DAT) 1.x via a native module.
  iOS min 17.2, Android minSdk 31. Pin the SDK version.
- Use ONLY non-experimental DAT features: registration, device state (worn/removed, folded, battery, thermal).
- Audio: glasses act as a Bluetooth headset (HFP mic in, speech out). Earcons pre-loaded.
- Speech-to-text: on-device first (ar-AE, en-US), cloud fallback via our backend proxy.
- Text-to-speech: Arabic (UAE) + English voices.
- Optional LLM fallback for unmatched speech: Meta Model API (muse-spark-1.3), only through our backend proxy. No API keys on device.
- Reuse existing Tapy state: live location, geofences, alarms, push, battery. Do not duplicate it.

## Rules for every glasses line
- ≤ 20 words, answer first, end with a question or instruction.
- Earcon < 0.5 s after speech; spoken answer ≈ 3 s.
- Reply in the language the user spoke; never switch to English unasked.
- Safety lines come from templates in src/glasses/templates.en.ts and templates.ar.ts, never from an LLM.
- Explicit yes/no only before CALL. Directions need no confirm.
- Repair: 2 short reprompts, then hand off to the phone. Silence: rephrase, restate, stop.
- Speak only if Glasses Mode is on AND the glasses are worn; otherwise use the normal phone push.
- Discreet mode: zone names only, no addresses. SOS always spoken (without location in discreet mode).
- Never speak wellness numbers. Abnormal vitals (once the backend sends an alarm for them) may be
  spoken as a non-numeric line, e.g. "Sara's heart rate looks unusual. Check the Tapy app." (approved 4 Nov)

## Alert gate
Speak: SOS, FALL ("possible fall"), ZONE_EXIT (only zones with alertOnGlasses, and not if caregiver < 100 m),
REMOVED, BATTERY_CRITICAL (only outside a zone). Everything else = phone only.
Dedup 10 min. "Not now" snoozes non-urgent alerts for that watch for 30 min (never SOS).
Acknowledgement by any family member stops repeats for everyone.

## Intents (v1)
WHERE(name), STATUS(name), DIRECTIONS, CALL(name), ACK, NOT_NOW, AGAIN, STOP.
Stop words: stop, cancel, done, خلاص. Match names against each watch's spoken-name list (Sara / سارة / Sarah).

## Out of scope
Camera, touchpad/buttons, motion, watch settings by voice, history replay, geofence editing,
AI wellness chat, Meta AI Connector.

## How to work
- Small steps. After each step: build, run on the Mock Device Kit, show me, stop for review.
- Use search_dat_docs for current DAT APIs. Never guess SDK method names.
- Keep Glasses Mode logic (session manager, intent router, composer, alert gate) in pure,
  unit-tested TypeScript under src/glasses/.
- Don't break existing app features; don't change backend contracts without asking.
## NEW DIRECTION (4 Nov): "Aman Awareness" for blind and low-vision users
The wearer is blind or low-vision and wears BOTH Meta glasses and the Tapy watch.
The camera understands what's around them and speaks short, useful information.
For now there are NO glasses: use the PHONE CAMERA as the camera source
(phone worn on a chest strap / held at chest height). Glasses come later via DAT.

### Camera source (must be swappable)
CameraSource interface: start(), stop(), onFrame(jpegBase64, timestamp), onError(reason).
- PhoneCameraSource: implement now.
- GlassesCameraSource (DAT camera stream / Mock Device Kit): later, same interface.

### Analysis (two layers)
1. Cloud: Meta Model API (Muse Spark, OpenAI-compatible, api.meta.ai/v1). Verify the
   current model name, image input format and limits with search_dat_docs / dev.meta.ai docs.
   Send downscaled frames (~512 px, JPEG ~60%) every 1.5–2 s. Ask for STRICT JSON only:
   {"events":[{"type":"waving|person_approaching|obstacle_ahead|stairs|none",
   "direction":"left|ahead|right","distance":"near|far","confidence":0-1}],
   "scene":"<max 12 words>"}
2. On-device (only if time allows): fast person/pose detection for waving.
   Assess feasibility in our Expo app first; don't add it without approval.

### Event rules
- URGENT (obstacle_ahead near, stairs): "Stop. Obstacle ahead." / "Stop. Stairs ahead."
  + urgent earcon + distinct phone vibration pattern. Requires confidence ≥ 0.7 in
  2 consecutive frames, or ≥ 0.85 in a single frame (approved 5 Nov, to cut delay).
  Demo mode: always 1 frame.
- AWARENESS (waving, person_approaching): "Someone is waving at you, on your left."
  Max once per 10 s per event type. Never identify people, never describe faces.
- On request ("What's in front of me?" button / later voice): speak "scene" in one breath.
- Speech: expo-speech, ≤ 12 words, English first; Arabic later.
- Urgent speech interrupts awareness speech.

### Failure states (always spoken, never silent)
- Camera unavailable: "Camera off. Awareness paused."
- No network: "No connection. Awareness paused." (re-check every 5 s, say "Back online.")
- Analysis slow (> 4 s) or failed: "Analysis delayed." (once, then earcon only)
- Low confidence: say nothing for urgent; for on-request: "I'm not sure."

### Watch
- No supported "vibrate now" watch command is known. Watch vibration = SIMULATED:
  show a clearly labelled "SIMULATED: watch vibration" toast. Never claim it is real.
- Existing watch safety features (SOS, fall, location, family) stay as they are.

### Safety, privacy, keys
- This is a prototype, NOT a mobility aid. Show this text on the Awareness screen.
- Frames are never stored on disk or server; nothing is sent when Awareness is off.
- The Meta API key NEVER goes in the app. Calls go through a small proxy
  (our backend or a dev proxy). Ask me which.
- Debug overlay (dev only): last event, confidence, round-trip latency, frames/min.
## Status (5 Nov)
Built: DAT state + Mock Device Kit; spoken SOS / FALL / REMOVED / VITALS (button only) /
ZONE_EXIT (zones marked "say when leaving", silent if caregiver < 100 m) / BATTERY_LOW (outside
zones only); voice v1 (all 8 intents, EN + Gulf Arabic, on-device STT, names + number per watch
stored on the phone, hands-free next step after an alert while the app is open); discreet mode
(on by default); Aman Awareness on the phone camera via the Azure proxy, EN + AR warnings.
Open (needs someone else):
- Backend: SOS/fall alarm records not arriving (latest 1 Sept); abnormal-vitals alarm; an
  "acknowledged" endpoint so ACK stops repeats for the whole family; cloud STT fallback proxy.
- GlassesCameraSource (DAT camera stream) once glasses/time allow; on-device waving detection
  needs approval; iOS native module not built; native Gulf Arabic review of all Arabic lines.
- "Call" opens the dialer (no CALL_PHONE permission); Azure scene captions are English only.
## Status (24 Nov) — glasses flows, see docs/GLASSES_FLOWS.md
Built (QA APK v13): glasses session independent of the camera (GlassesLink + linkMachine, refresh,
5 s heartbeat, backoff, keep-connected foreground service); one voice queue for all speech
(call > safety > system > info, "Voice plays on" row); call reliability (join first, 20 s grace,
2 rejoins, call continues in background, Agora event log); family call = sound first, video after a
capture-button hold (in-call messages to the family, no server change); capture button via DAT
Inputs with a tested state machine; short press = describe the surroundings (camera on only for
the picture).
Approved exception (24 Nov): DAT Inputs (`mwdat-inputs`, experimental, dev/beta channels only)
for the capture button, for the demo. Not publishable to production until Meta makes it GA.
Needs real glasses / two phones: background session acceptance, short press also taking a Meta AI
photo, Bluetooth speech route, a real family call end to end, Inputs without a Developer Center app.
