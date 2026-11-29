# 8 AM demo: test script, risks, fallback

APK: `Tapy-Aman-test-25Nov-v17-handsfree.apk` (fallback: v14 = calls fix only, v13 = before tonight).
Install on **both** phones. Wearer's phone: Meta AI + glasses connected, Developer Mode on.
Glasses connected to the wearer's phone **for audio** (phone Bluetooth settings).

## 0. Server (once, before 7:30)
- Upload `tools/awareness-laravel/AmanAwarenessController.php` (adds `ask`, nothing else changes)
  and add `Route::post('awareness/ask', [AmanAwarenessController::class, 'ask']);` to the
  `api/aman` group. Without it: questions fall back to a scene description (no follow-ups).
- Check: `GET /api/aman/health` → `"ok":true,"provider":"muse"`.

## 1. Video call, both directions (P1)
| Step | Expected |
|---|---|
| Wearer phone: Glasses tab | Green **"Ready for family calls"** (else: the exact problem, e.g. no watch on this account) |
| Family phone: Glasses → **Open live view** | Family can talk at once; screen "Waiting for Rawda to start the camera" |
| Wearer phone (screen ON or OFF) | Answers within ~3 s; glasses: "Family is calling. Hold the capture button…" |
| Hold capture button (or yellow **Start camera**) | Beep → "Starting the camera" → "Camera on" → family sees the live view |
| Talk both ways | Family voice in the glasses; wearer heard on the family phone |
| Wearer starts a call (Glasses tab → call family) | Family phone rings (Tapy open) → Accept |
| End on either side | Both end; family screen shows the call log lines (test build) |

If it fails: screenshot the family phone after the call ends (6 log lines) + the wearer's Glasses tab.

## 2. Live view UI (P2)
- Wearer phone, Awareness on: the picture moves smoothly (~10 fps), **no blinking / blank frames**,
  no pulsing indicator on the picture.
- Family phone in a call: full-screen video, timer, Speaker / Mute / End.

## 3. Awareness conversation (P3)
| Step | Expected |
|---|---|
| Start awareness | "Awareness on." then a **room description**: "You're in a living room. Sofa on your left…" |
| Face a table and just **say** "What's in front of me?" (no button; wait until Tapy is quiet) | Short tone, then "In front of you is a wooden table with some items on it." |
| Say "What are the items?" | "A laptop, a mug, keys and a phone." |
| Say "Where are the keys?" | "On the right side of the table, next to the mug." |
| Say "Tapy" (the name alone) | Describes what is in front |
| People chat nearby (not a question) | Ignored |
| Backup: capture button short press or **Ask a question** on the phone | Same as asking out loud |
| Walk slowly towards the table | ~2.5 m: "Table ahead, about 2 metres. Bear right." → < 1 m: "Stop. Table directly ahead. Step left." (faster, urgent tone, vibration) |
| Ask a question, then walk into a chair while it answers | "Stop. Chair…" interrupts the answer; the answer is said again after |
| Stand still in front of the table | The warning is **not** repeated every frame (again only after ~4.5 s, or when closer / side changes) |

Latency (logcat, test build): `[safety] … capture→speech N ms` (target < 1000),
`[talk] answer end of question → answer starts N ms` (target < 3000).

## Known limitations / demo risks
- **Hands-free listening** uses the phone's on-device speech recognition. It listens only when Tapy
  is quiet; speak after Tapy finishes. On some phones the recognizer makes a short beep each time it
  starts listening. Questions are answered when they start with a question word (what / where / is /
  describe / read …) or with the name "Tapy". Switch off: wearer settings → **Ask questions out loud**.
- **Not tested on real glasses tonight** (emulator only). Glasses mic for questions uses Bluetooth
  call audio (SCO) just while listening; some phones take ~1 s to switch: wait for the beep.
- Distances are **estimates** from box size and typical object heights (tune in
  `src/awareness/safety.ts`: `CAMERA_VFOV_DEG`, `TYPICAL_HEIGHT_M`, `WARN_DISTANCE_M`).
  Only objects the on-device detector knows are named (person, chair, table, sofa, TV, plant, bed,
  bike, car…). Walls, doors and glass are not warned about by the safety layer; stairs still come
  from the cloud.
- Questions need the `/ask` server endpoint (section 0) and internet. Answers take ~2–4 s.
- Speech during a video call (prompts) plays through the call audio route; if a prompt is not heard in
  the glasses, the phone screen still shows it.
- The capture button needs Inputs enabled in the Wearables Developer Center ("Capture button:
  Ready" in settings). Without it: use the on-screen **Ask a question** / **Start camera** buttons.
- Wearer's phone: keep Tapy running (the "Connected to your glasses" notification). Force-stop or
  battery saver kills it: set battery use to Unrestricted.

## Fallback plan (live)
1. Call does not connect → on the wearer's phone open Tapy → Glasses tab (screen on), check the
   green line, call again. Still failing → show the live view from the wearer's phone screen.
2. Question not answered → use **What's in front of me?** (describe; no server change needed).
3. Glasses audio silent → phone speaker works (check "Voice plays on"); reconnect glasses audio in
   Bluetooth settings.
4. Warnings too early/late → say it is distance-estimated; tune constants after the demo.
5. Anything else → install v14 (calls fix only) or v13 (yesterday's demo build).
