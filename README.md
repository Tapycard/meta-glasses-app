# Tapy Aman · Meta glasses app

Tapy Aman connects **Ray-Ban Meta glasses** and the **Tapy watch** to help blind and
low-vision people, and lets their family see and talk to them.

> **Prototype — not a mobility aid.** Always use a cane, guide dog or sighted guide as well.

**Android only** (iOS not built yet) · Expo SDK 53 · React Native 0.79 ·
Meta Wearables Device Access Toolkit (DAT) **1.0.1** · Agora video calls

---

## What it does

| Feature | For whom | How |
|---|---|---|
| **Live view (video call)** | Family | Family taps **Open live view** → the wearer's phone answers by itself and the glasses camera starts automatically (2 clear pictures a second) |
| **Awareness** | Wearer | Describes the room on start; warns only about things **in the walking path and close**, named and with distance: *"Table ahead, about 2 metres. Bear right."* → *"Stop. Table directly ahead. Step left."* |
| **Ask out loud** | Wearer | Hands-free: *"What's in front of me?"*, *"What are the items?"*, *"Where are the keys?"* — answers use the current camera view and remember the conversation |
| **Capture button** | Wearer | Short press = ask / describe · hold during a family call = start video (DAT Inputs, experimental) |
| **Watch alerts in the glasses** | Family with glasses | SOS, possible fall, watch removed, zone exit, low battery — spoken in the glasses |
| **Stays connected** | Both | Glasses stay connected with the camera off and in the background (notification "Connected to your glasses") |

All speech goes through one priority queue (warnings first) and plays in the glasses when they are
the phone's Bluetooth audio, otherwise on the phone speaker.

---

## Requirements

- **Node.js 20+** and npm
- **Android Studio** (Android SDK, JDK 17 — the bundled `jbr` works), a phone with **Android 12+**
- **Ray-Ban Meta glasses** (Gen 1 / Gen 2 supported by DAT 1.0.1) or the built-in simulated glasses
- **Meta AI app** (V292+) on the phone, glasses firmware V128+, **Developer Mode** on
  (Meta AI → Settings → App Info → tap *App version* 5 times)
- Our server (Laravel) for AI vision and video calls — see [Server](#server)

---

## Setup

```bash
# 1. Get the code
git clone https://github.com/Tapycard/meta-glasses-app.git
cd meta-glasses-app
npm install

# 2. Keys (never commit real values)
cp .env.example .env      # fill in the values
cp .env.example .env.qa   # same values, used by QA test builds
```

Files that are **not in git** and must be added locally:

| File | Where to get it |
|---|---|
| `.env`, `.env.qa` | Copy `.env.example` and fill in (proxy URL + token, Maps key, app keys) |
| `android/app/google-services.json` | Firebase console → Project settings → Android app |
| `config/firebase/google-services.json`, `config/firebase/GoogleService-Info.plist` | Firebase console |
| `android/app/src/main/assets/models/*.gguf` | See [models README](android/app/src/main/assets/models/README.md) (Hugging Face) |

Meta DAT runs in **Developer Mode** (app ID `0`). For a release build set `MWDAT_APP_ID` and
`MWDAT_CLIENT_TOKEN` from the Wearables Developer Center (see `.env.example`).

---

## Run and build

```bash
# Development build on a connected phone / emulator
npm run android

# Start Metro only (when the dev build is already installed)
npm start
```

**QA test build** (release APK with simulated glasses and test tools; ~15 min):

```bash
# Git Bash on Windows / bash on macOS-Linux
set -a; . ./.env.qa; set +a
export TAPY_QA=1 NODE_ENV=production NODE_OPTIONS=--max-old-space-size=4096
cd android && ./gradlew assembleRelease -q
# APK: android/app/build/outputs/apk/release/app-release.apk
```

Install on a phone:

```bash
adb install -r android/app/build/outputs/apk/release/app-release.apk
```

> Close the Android emulator during the build if the PC has little memory.

---

## Tests

```bash
# Type check
npx tsc --noEmit -p .

# All unit tests (state machines, safety layer, voice queue, call rules, …)
node --test --experimental-strip-types \
  src/design/contrast.test.ts src/design/glasses/glassesStatus.test.ts \
  src/awareness/*.test.ts src/awareness/call/*.test.ts \
  src/awareness/onDevice/detections.test.ts src/glasses/*.test.ts
```

---

## How to use (phones + glasses)

**Wearer's phone** (the phone that goes with the glasses):

1. Meta AI: pair the glasses, Developer Mode on.
2. Tapy → **Glasses** tab → *"Is this the phone of the person wearing the glasses? Set it up"* → **Set up**.
3. **Connect glasses** → approve Tapy in Meta AI → card shows **Connected**.
4. Check **"Ready for family calls"** (green) on the Glasses tab.
5. **Start awareness** → hear the room → ask out loud: *"What's in front of me?"*

**Family phone:** Tapy → **Glasses** tab → **Open live view** on the person's card.

Testing without glasses (QA build): Glasses → your own glasses → **Developer tools · Mock Device Kit**
(pair, wear, battery, capture button presses); Settings → **Design system (test build)** for call demos.

Step-by-step guides with pictures: `Tapy-Aman-Connect-Meta-Glasses-Steps.pdf`,
`Tapy-Aman-New-Glasses-Features-How-to-use.pdf` (shared separately).

---

## Server

The app talks to our Laravel proxy (`EXPO_PUBLIC_AWARENESS_URL`, header `X-Aman-Token`).
Source: [`tools/awareness-laravel/`](tools/awareness-laravel/). Routes: [`routes-snippet.php`](tools/awareness-laravel/routes-snippet.php).

| Route | Purpose |
|---|---|
| `GET  /api/aman/health` | Status |
| `POST /api/aman/awareness/analyze` | Obstacles / stairs / people (JSON) |
| `POST /api/aman/awareness/describe` | One-sentence scene description |
| `POST /api/aman/awareness/ask` | Questions about the current view, with history |
| `POST /api/aman/call/start` · `join` · `end`, `GET call/incoming` · `status` | Video call records + Agora tokens |

API keys (Meta / Azure / Agora certificate) live **only in the server `.env`**, never in the app.

---

## Project structure

```
modules/tapy-glasses/android/   Native module: DAT session, camera, capture button, Agora call,
                                keep-connected service, face blur, on-device detector
src/glasses/                    Connection state machine, voice queue, capture button, alerts (tested)
src/awareness/                  Awareness, safety layer, conversation, describe (tested)
src/awareness/call/             Video call screens and rules (tested)
src/design/                     Design system and glasses UI components
screens/, components/           Existing Tapy app screens
tools/awareness-laravel/        Server controllers for the proxy and calls
docs/                           GLASSES_FLOWS.md (how it works), DEMO_8AM_TEST_SCRIPT.md (test script)
```

More detail: [docs/GLASSES_FLOWS.md](docs/GLASSES_FLOWS.md) · test script:
[docs/DEMO_8AM_TEST_SCRIPT.md](docs/DEMO_8AM_TEST_SCRIPT.md).

---

## Known limits

- **Capture button** uses DAT *Inputs* — experimental (dev/beta release channels only) and must be
  enabled for the app in the Wearables Developer Center.
- **Gen 3 / Ray-Ban Meta Optics** may need DAT **1.1.0** (Optics is listed only from 1.1.0).
- Distances in warnings are estimates from the on-device detector; walls and doors are not warned about.
- Answers to questions take ~3–5 s (Muse Spark through the proxy).
- Arabic lines need a review by a native Gulf Arabic speaker.

## Security

No secrets in this repo. Keys go in `.env` / `.env.qa` (ignored) or the server `.env`.
Never commit Firebase files, keystores or `.env*` (except `.env.example`).
