# Tapy Aman: design audit and redesign plan

Status: **audit only, nothing redesigned yet.** Waiting for review before Phase 1.
Date: 24 Nov 2026 · App: Expo SDK 53 / React Native 0.79 · Android first.

## 1. What we have

| Area | Today |
|---|---|
| Styling | `StyleSheet.create` per screen. Two token files that disagree: `styles/ui.js` (`UI`: ink #111114, teal accent) and `styles/global.js` (`GlobalColors`: navy #1c232f, green, #f44336 red). Hundreds of hard-coded hex values on top. |
| Font | Tajawal (Latin + Arabic) everywhere. Old screens mix it with `fontWeight: "bold"`. |
| Icons | Ionicons (`@expo/vector-icons`), mixed filled and outline. |
| Motion | `components/motion.js` (RN `Animated`: FadeInView, PulseRing, PressableScale, useReducedMotion). Reanimated 3.17 is installed but barely used. |
| Already installed, so no new heavy dependencies needed | reanimated, gesture-handler, react-native-svg, expo-linear-gradient, expo-haptics. |
| Navigation | Native stack (App.js) plus bottom tabs (`TabNavigator.js` + custom `BottomTabBar.js`). Tabs: Home, Glasses (Android), Functions, Health, Activity, Geofence. |
| Languages | English and Arabic (i18n + `I18nManager.forceRTL`). |
| Size | About 26,600 lines in screens and components; the largest are FunctionsTab (4,700) and Chatbot (3,150). |

## 2. Brand palette (decided)

The Tapy logo is **black and white only**, so the product is **monochrome**:

- Ink `#111114` (primary, text, primary buttons), white, and greys made only from tints and opacities of the ink.
- **No accent colour.** The teal (`#0E9384`), navy and green, and the indigo and blue category colours are removed.
- Green, amber and red are used **only for status**: online/ok, warning, SOS/fall/offline/error. They are never decoration.
- **Light mode is the default.** Dark mode follows the phone setting. The call and glasses-camera screens are always dark.

## 3. Screens and components

**First run:** Splash, Login, Signup (2 steps: account, then device).

**Watch, the main device:**
- DeviceConnectionScreen: add a watch by IMEI.
- AddedDeviceListScreen, ShareAddedDevice, SharedDeviceDetails.
- WatchEditorScreen.

**Meta glasses, the second device:**
- GlassesTab: family view, or the wearer's phone with Awareness.
- GlassesScreen: watch alerts spoken on the glasses, plus voice settings.
- GlassesCallScreen (wearer) and IncomingCallScreen (family).

**Tabs:** Home (map + watch card), Functions, Health, Activity, Geofence (Faces is a stub).

**Other:** Settings, Profile/EditProfile, Subscription, Alarm, LocationHistory, Geofence add/edit/editor, VitalDetail, Chatbot, AIServices, VideoCall, MapRouteAnimation.

**Components:**
- Buttons: AuthButton, CustomButton, `IconButton.js` (unused), PressableScale, plus many inline buttons.
- AppDialog and toastConfig; `Toast.js` (unused).
- SharedHeader, BottomTabBar.
- `SkeletonLoader.js` (effectively unused), `LoadingContainer.js` (unused and broken).
- `CustomModal` and `CustomInput` (duplicates of AppDialog and AuthField).

## 4. Findings

### 4.1 Consistency
1. **Two design systems.** Login, Signup, Home, header and tab bar use `UI`. The device, sharing, subscription, profile and call screens use `GlobalColors`. Even "danger" differs: `#DC2626` vs `#f44336`.
2. **At least four button styles**, with radii of 8, 12, 16, 18 and 20.
3. **Two status visuals for the glasses:** GlassesScreen has its own badge and pulse, and GlassesTab has another.
4. **Duplicate and dead code:** `IconButton.js`, `Toast.js`, `LoadingContainer.js`, `CustomModal`, `LogoTitle`, `EmojiText`, `StartNavigator.js` and `WatchEditorScreen (2).js` are unused.

### 4.2 Connection experience (highest priority)

**Watch (DeviceConnectionScreen):**
- No real pairing flow: a name and IMEI form, then it leaves the screen.
- No "waiting for the watch", success or failure state, and no check that the watch is reachable.
- The button is not disabled while saving, so a double tap can add the watch twice.

**Watch status on Home:**
- Good online/offline badge and pulse.
- But "unknown" is shown in red like offline, which may alarm families.
- Errors are swallowed: the user sees "No GPS data" with no reason and no retry.
- No "last updated 5 min ago" warning when data is stale.
- The device list rows show no online or battery status.

**Meta glasses:** the flow is honest but plain. Connect opens the Meta AI app, the user approves, comes back, and sees "Glasses connected".
- There is no step indicator and no success moment.
- "Glasses not nearby" and the error states are text only.
- Facts the design must respect:
  - Connecting happens in the Meta AI app, so a "scanning for your glasses" radar would be fake.
  - Meta's SDK provides battery, worn/removed and folded state, but **no signal strength**.

**No phone-offline handling anywhere:** there's no NetInfo, and "offline" only ever means the watch.

### 4.3 Missing states

| Screen | Loading | Empty | Error | Offline |
|---|---|---|---|---|
| Home | skeleton + spinner | `Alert` only | swallowed | – |
| Device list | **none** ("no devices" flashes while loading) | text only, no action | `Alert` | – |
| Share device | – | text | `Alert` | – |
| Shared device details | spinner | yes | yes + retry | – |
| Add watch | button spinner | n/a | inline text | – |
| Subscription | button spinner | n/a | `Alert` | – |
| Glasses tab | spinner | "No Tapy watch" text | inline | spoken only (Awareness) |

_(For Functions, Health, Activity, Geofence, Settings, Profile and Chatbot, see 4.6. Only Alarm and SharedDeviceDetails have an error state with Retry. No screen has an offline state.)_

### 4.4 Accessibility
- `accessibilityRole` is used almost nowhere: only the BottomTabBar and some glasses screens. The header back button has no label.
- Touch targets below 44 pt: Home action circles (40), header icon buttons (42), language pills (~24).
- Hard-coded English in an app that is also Arabic: Home alerts, "Settings", "Device", "IMEI:", error strings in SharedDeviceDetails, and most glasses and call screens.
- RTL: `isRTL ? "left" : "left"` appears 22 times (no effect). The Subscription screen flips by hand on top of `forceRTL`, so Arabic probably ends up flipped back to left-to-right.
- Splash and the AuthLayout pulse ignore Reduce Motion; motion.js already respects it.

### 4.5 Loading and motion
- Only Home has a skeleton; every other screen has a spinner or nothing.
- The splash screen always waits 3.5 s, then shows an 80 px spinner on black (the app is white).
- Some `Animated.Value`s are created on every render (device list, share).

### 4.6 Functions, Health, Activity, Geofence, Settings, Profile, Chatbot

| Screen | Palette (UI / GlobalColors / hard-coded hex) | Loading | Empty | Error | Notes |
|---|---|---|---|---|---|
| FunctionsTab (4.7k lines) | 64 / 31 / 51 | spinner overlay | – | `Alert` | 12 different radii; mixes react-native-paper `Button` with custom buttons; English "Select Frequency", "Save", "Success"/"Error" |
| HealthTab | UI + 5 off-token greys | **skeleton** (only one) | – | treated as "no data" | Fonts at 9–11 pt are too small for older users. Removed from the tab bar; reached from Home only. |
| ActivityTab | UI + 10 (own teal and blue/orange) | spinner | no-device notice | swallowed | Nice count-up animation; small fonts |
| GeofenceTab | UI / 3 | spinner | **good** | translated `Alert` | Add (+) button has no label |
| VitalDetail | UI + 7 | spinner | empty chart | swallowed | Period picker has no label |
| Alarm | GlobalColors / 1 | spinner | yes | **error + Retry** | Best old-style screen |
| LocationHistory | UI / 4 | spinner | yes | swallowed | Shows raw lat/lng to 5 decimals, meaningless to families |
| GeofenceEditor | UI / 2 | spinner | – | translated `Alert` | Most labelled buttons of any screen |
| WatchEditor | GlobalColors 79 | – | – | – | 5 raw `Modal`s |
| Settings | GlobalColors 60 / 6 | – | n/a | – | Grey switch colours hard-coded |
| Profile / EditProfile | GlobalColors | spinner | n/a | English `Alert` | Old CustomButton/CustomInput look |
| Chatbot (3.1k lines) | GlobalColors 31 / 43 | spinner | – | – | Its own EN/AR text tables instead of i18n; "AI Chatbot" title and 3 header icons have no labels |
| AIServices | GlobalColors / 1 | – | – | – | Same "left"/"left" right-to-left bug, so the Arabic layout is wrong |

Across these screens:
- **No screen sets `accessibilityRole`.** The shared `PressableScale` doesn't add one either.
- **"Back", "Play" and "Pause" labels are hard-coded in English.**
- **A failed request looks the same as "no data"** on Activity, VitalDetail, LocationHistory and Health, so families can't tell an outage from a quiet day.
- **The heartbeat and spin loops ignore Reduce Motion** (Health, VitalDetail, Activity).
- **Headers are mixed:** `SharedHeader` on some screens, home-made floating round buttons on others.

### 4.7 Bugs and dead code found during the audit (outside the redesign)
- **Security: a ZEGOCLOUD app ID and app sign are in plain text** in a commented-out block (`screens/VideoCallScreen.js:172-173`). A comment still ships in the source and in any repo copy. **That key should be rotated in the ZEGOCLOUD console and the lines deleted.** I have not touched it; that's your call.
- **Broken route:** FunctionsTab navigates to `"VideoCallScreen"` (`FunctionsTab.js:457`), but that route isn't registered in App.js, so tapping it does nothing or throws.
- **Dead files (11):**
  - screens: AddGeofenceScreen, EditGeofenceScreen (both replaced by GeofenceEditor), `WatchEditorScreen (2).js`, FunctionActionTab, FacesTab, MapRouteAnimationScreen;
  - navigator: StartNavigator;
  - components: IconButton, Toast, LoadingContainer (also broken), CustomModal.
  - They should be removed in Phase 2, with backups kept.

## 5. Redesign plan (phased; build, test and screenshots after each phase, then stop for review)

**Phase 1: foundation (no screen changes visible yet)**
- `src/design/tokens.ts`:
  - colour (monochrome ramp ink-50…ink-950; status green/amber/red, each AA-checked on light and dark);
  - type scale (Tajawal; 6 sizes);
  - 4/8 spacing, radii (8 / 14 / 20 / pill), elevation, motion (150 / 250 / 400 ms, `cubic-bezier(0.22,1,0.36,1)`, spring 300/30).
- `ThemeProvider`, with light by default and dark from the system setting.
- `styles/ui.js` and `styles/global.js` re-export from the tokens, so old screens keep working while they're moved over.

**Phase 2: component library**
- Button (primary/secondary/ghost/danger, 52 pt, press scale 0.97 + haptic), IconButton (44 pt, labelled).
- Card, StatusPill (animated between states), ProgressSteps, Toggle, Segmented (sliding indicator).
- Skeleton (shimmer), EmptyState, ErrorState (cause + Try again + Help), OfflineBanner (NetInfo; a small Expo package, which I'll flag before adding).
- Toast, Sheet/Modal.
- Reanimated for all motion, with Reduce Motion fallbacks. Old duplicates are deleted only after nothing imports them.

**Phase 3: connection experience first**
- **Glasses:**
  - steps "Open Meta AI → Approve → Back in Tapy → Ready";
  - a monochrome glasses illustration (SVG), with a breathing glow while waiting;
  - a success check with a light haptic;
  - a persistent pill: "Glasses · worn · 82%";
  - clear "Not nearby" and error states with Try again.
- **Watch:** "Add your watch" as steps (name → IMEI or scan → checking it's online → ready), with an honest "waiting for the watch to come online" step and a double-tap guard.
- **Home watch card:** status pill (Online · 76% · updated 2 min ago); neutral "unknown"; a stale-data warning; error with retry; animated number changes.

**Phase 4: other screens**
1. Home
2. Device list, share and details
3. Settings and profile
4. Subscription
5. Health, Activity, Geofence, Functions (large, so done last)

Each move removes hard-coded colours, fixes RTL, and adds labels, roles and all four states.

**Phase 5: documentation and checks**
- `DESIGN_SYSTEM.md`.
- Final checklist: monochrome only, AA contrast, Reduce Motion, all states, i18n, tests and type check passing, QA build.

### Ground rules
- No logic, API or backend changes. The glasses and awareness logic in `src/glasses` and `src/awareness/*.ts`, and its 62 tests, stays untouched.
- Spoken safety lines, templates and the call and awareness behaviour don't change, only how they look.
- Large screens (FunctionsTab, Chatbot) are re-skinned with the new tokens and components, not restructured.

### Effort, honestly
Phases 1–3 are about 3–4 working days. Phase 4 for every screen is another 5–7 days. If the Meta demo is soon, we do Phases 1–3 plus Home first; that covers the screens shown in the demo.
