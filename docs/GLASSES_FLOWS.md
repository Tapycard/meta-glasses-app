# Glasses flows (connection, voice, calls, capture button)

How the Meta glasses part of Tapy Aman works after the 24 Nov changes (steps 1–6).
Android only. DAT (Meta Wearables Device Access Toolkit) 1.0.1. Pure logic lives in
`src/glasses/` and `src/awareness/call/` and is unit-tested; native code in
`modules/tapy-glasses/android/` only forwards SDK state and events.

Run the tests:

```
node --test --experimental-strip-types src/design/contrast.test.ts src/design/glasses/glassesStatus.test.ts \
  src/awareness/*.test.ts src/awareness/call/*.test.ts src/awareness/onDevice/detections.test.ts src/glasses/*.test.ts
```

---

## 1. Glasses connection (independent of the camera)

| Piece | File |
|---|---|
| One DAT session, open whether the camera is on or off | `GlassesLink.kt` |
| Camera = capability attached to / detached from that session | `GlassesCamera.kt` |
| Policy: when to open / close, backoff, status | `src/glasses/linkMachine.ts` (tested) |
| Runner: heartbeat every 5 s (real SDK read), backoff timer, refresh | `src/glasses/linkManager.ts` |
| Keep connected in the background (foreground service + notification) | `GlassesLinkService.kt` |

- **States shown:** Connected / Connecting / Not nearby / Error (with the reason in plain words).
  "Connected" means Bluetooth up **and** the session STARTED.
- **Refresh:** "Refresh status" button and pull-to-refresh on both glasses screens, plus an
  automatic check when a glasses screen opens, every 5 s, and on return to the app.
- **Reconnect:** 1 s, 2 s, 4 s, 8 s, 16 s, 30 s (cap); errors the user must fix (permission,
  update, heat, battery) retry every 30 s. STARTED resets the backoff.
- **Background:** while the glasses are approved and "Stay connected in the background" is on
  (default), an ongoing notification "Connected to your glasses" keeps Tapy and the session alive,
  also after Tapy is swiped away. Force stop / reboot end it until Tapy is opened.

**Root cause (camera-dependent connection):** the DAT session was created inside the camera
code, so stopping the camera stopped the session, and nothing could use the glasses without the
camera (no button events, slow camera start every time).

## 2. One voice for everything

| Piece | File |
|---|---|
| Priority queue: call > safety > system > info | `src/glasses/voiceQueue.ts` (tested) |
| Player: earcon → gap → speech; TalkBack when it is on | `src/glasses/voiceOut.ts` |
| Where it plays (glasses Bluetooth / wired / phone speaker) | native `getAudioOutput()`, row "Voice plays on" |
| Glasses notices: disconnected / connected / battery low | `src/glasses/glassesNotices.ts` (tested) |

- All speech goes through `voice.say()`: Awareness (`announcer.ts`), watch alerts and voice
  answers (`speaker.ts`), call prompts (`GlassesCallScreen.tsx`), glasses notices.
- A higher priority interrupts a lower one; an interrupted call/safety/system line is replayed,
  an interrupted description is dropped. Descriptions never queue behind other speech. Duplicates
  are dropped.
- Android sends speech to the current media output: the glasses while they are the phone's
  Bluetooth audio device, otherwise the phone speaker (the fallback). Tapy cannot force a route;
  the row "Voice plays on" shows it and explains the fix when the glasses are connected but not
  for audio.
- Not changed: the phone-only chatbot screen (`ChatbotScreen.js`) keeps its own speech.

## 3. Video calls (Agora) — reliability

| Piece | File |
|---|---|
| Rules: grace, rejoin, give up | `src/awareness/call/callMachine.ts` (tested) |
| Event log (logcat tag `TapyCall`, last 30 in the call state) | `AgoraCall.kt` |

**Root causes found:**

1. The wearer's phone started the glasses camera **before** joining the call (Meta AI permission,
   glasses wake-up, up to 20 s) while the family waited; the server marks a call missed after
   45 s; a camera failure failed the whole call.
2. Leaving the app (screen off, Meta AI permission screen, a notification) **hung up** the call.
3. The other side dropping for a moment (`remoteCount` 0) hung up at once.
4. An Agora "failed" connection hung up at once; a long "reconnecting" was never retried.
5. No logging, so failures could not be diagnosed.

**Now:** join first (sound works at once), camera after; the call goes on in the background;
"Reconnecting…" for 20 s before ending; two automatic rejoins (2 s, 5 s) with the same call
credentials; every Agora event logged with a readable reason (test builds show the last 6 lines on
the family screen when a call ends). Agora handles NAT/TURN itself; there is no STUN/TURN config.
Tokens are issued for 1 h, the longest a call lives on our server.

## 4. Family-initiated call: sound first, video on a hold

| Piece | File |
|---|---|
| Rules: prompt, repeat, give up, start, fail | `src/awareness/call/videoRequest.ts` (tested) |
| In-call messages to the family (`video:waiting` …), Agora data stream | `AgoraCall.sendSignal()` |

1. Family taps **Open live view** → the wearer's phone answers with **sound only** (nothing is
   sent, even if Awareness has the camera on).
2. Glasses: *"Family is calling. Hold the capture button to start the camera for the video call."*
3. Hold (or the big **Start camera** tile) → beep → *"Starting the camera."* → video on.
4. No hold: the prompt repeats every 15 s (3 in total), then *"Video not started. You can keep
   talking…"*; the family sees "Rawda hasn't started the camera". A later hold still works.
5. Glasses not connected → talk only, family told. Camera refused / failed → spoken, family told,
   another hold retries. Hang-up / drops → section 3.

No server change: the family is told through small messages inside the Agora call.

## 5. Capture button (DAT Inputs — experimental)

| Piece | File |
|---|---|
| Inputs attached to the glasses session (camera on or off) | `GlassesInputs.kt` |
| State machine: press type × context → action, debounce | `src/glasses/captureButton.ts` (tested) |
| Router: native presses → actions; screens set the context | `src/glasses/captureRouter.ts`, `captureBus.ts` |

| Context | Short press | Hold | Double |
|---|---|---|---|
| idle (anywhere) | describe the surroundings | nothing | nothing |
| family call waiting for video | repeat the prompt | **start the video** | nothing |
| call with sound only | nothing | start the video | nothing |
| video call running | nothing | nothing (no accidental stop) | nothing |

The glasses report SHORT_PRESS / HOLD / DOUBLE_PRESS themselves. The same type within 0.8 s is a
duplicate; a short press within 1.5 s after a hold is its release. Logged as `[capture]`.

**Experimental:** `mwdat-inputs` is dev/beta only and cannot ship to a production release channel
yet; Inputs must be enabled for the app in the Wearables Developer Center ("Capture button: Not
enabled" shows otherwise). Exception to the "non-experimental only" rule approved 24 Nov for the
demo.

## 6. Describe the surroundings (short press)

`src/awareness/describeOnce.ts`, lines from `describeOutcome.ts` (tested) and `phrases.*.ts`.

Earcon + "Looking." → camera on only if it was off → one fresh picture → camera off → proxy
`/awareness/describe` (one sentence ≤ 12 words; steps, stairs, doors, traffic, obstacles first;
signs read; people never identified) → spoken. Press again to refresh; "Still looking." while busy.
Failures are always spoken (no glasses, no camera, offline, failed). The picture stays in memory
and is sent only because the wearer pressed.

---

## Testing without glasses (QA build)

Glasses → your own glasses → Developer tools · Mock Device Kit: pair / wear / battery, and
**Capture button: Short press / Hold / Double press**. Settings → Design system (test build):
call demos, including **"Wearer: family calls you (demo)"**. Diagnostic lines in logcat:
`[voice]`, `[call]`, `[capture]`, `[describe]`, tags `TapyGlassesLink`, `TapyGlassesInputs`,
`TapyCall`.

## Needs real glasses / two phones to confirm

- The glasses accept a session from a backgrounded app, and keeping it open does not get in the
  way of "Hey Meta" / recording in Meta AI; battery cost.
- A short capture press may **also** take a photo in Meta AI (Meta: "typically triggers a photo").
- Speech really plays in the glasses (Bluetooth route) and switches to the phone speaker when they
  disconnect.
- A real family call: sound first, prompt in the glasses, hold → video on the family phone,
  drop / rejoin, family-side messages.
- Inputs in Developer Mode without a Developer Center app (may report "Not enabled").
