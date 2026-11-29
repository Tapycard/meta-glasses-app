# Meta glasses section: audit, flow map and redesign plan

Status: **audit only, no glasses screens changed yet.** Waiting for review.
Date: 24 Nov 2026 · Builds on DESIGN_AUDIT.md (Phases 1–2: monochrome tokens + component library).

## 1. Who uses this section

This matters more than anything else here:

| User | Phone | Needs |
|---|---|---|
| **Family member** (sighted, often older) | their own phone | See what the glasses see ("Open live view"), talk; optionally hear watch alerts on their own glasses |
| **Wearer** (blind or low-vision) | the wearer's phone (chest strap / pocket) | Awareness ("Stop. Obstacle ahead."), "What's in front of me?", calls answered by themselves. Uses **TalkBack and speech**, not visuals |

So the wearer's screens must be **accessible first and beautiful second**:
- big targets and every change spoken;
- no motion that carries meaning on its own;
- high contrast.

## 2. Files

| Area | Files |
|---|---|
| Tab entry | `navigators/TabNavigator.js` (Android-only "Glasses" tab), `components/BottomTabBar.js` |
| Glasses tab (both roles) | `src/awareness/GlassesTab.tsx`: `GlassesTab`, `PhoneRoleLink`, `WearerView`, `GlassesStatus`, `OptionSwitch`, `FamilyView`, `Row` |
| Glasses settings / alerts | `screens/GlassesScreen.js`: hero badge, battery bar, setup steps, Glasses Mode switch, spoken-alert chips, device state tiles, dev tools |
| Glasses settings cards | `components/glasses/VoiceCard.js` (voice commands, names), `components/glasses/ZoneAlertsCard.js` |
| Calls | `src/awareness/call/GlassesCallScreen.tsx` (wearer), `IncomingCallScreen.tsx` (family), `IncomingCallWatcher.tsx`, `callUi.tsx` |
| Awareness UI | `src/awareness/DebugOverlay.tsx` (dev only) |
| Logic (not visual; stays as is) | `src/glasses/glassesState.ts` (`summarize` → status, battery, worn, folded, charging, overheating, needsUpdate), `src/awareness/*`, `src/glasses/*`, 62 tests |
| Native | `modules/tapy-glasses` (DAT 1.0.1: registration, device state, camera stream, Agora call, mock kit) |
| Text | `locales/en.json`, `ar.json` (`glasses.*`), plus hard-coded English in GlassesTab and the call screens |

## 3. Flow map (today)

```
Bottom tab "Glasses"
├─ FAMILY phone (default)
│   ├─ "See what their glasses see and talk to them."
│   ├─ per watch: [Open live view] ──► IncomingCallScreen (outgoing) ─► wearer's phone answers by itself
│   │                                   full-screen video · Speaker / Mute / End · "Camera off on the glasses"
│   ├─ "Your own glasses" ► GlassesScreen (spoken watch alerts on MY glasses)
│   │     Connect ─► Meta AI app (approve) ─► back ─► "Glasses connected"
│   │     Glasses Mode switch · alert chips · voice card · zone card · device state · dev tools
│   └─ link: "Is this the phone of the person wearing the glasses? Set it up" ─► confirm ─► WEARER
│
└─ WEARER phone
    ├─ GlassesStatus card: test mode / connected (worn · %) / not nearby / connecting / not connected [Connect]
    ├─ live preview (faces blurred) · status line
    ├─ [Start awareness] / [Stop] · [What's in front of me?] (while running) · scene card
    ├─ note: family can open your live view; Tapy answers by itself
    ├─ Settings: language EN/AR · auto describe · ring watch · disclaimer
    ├─ incoming family call ─► GlassesCallScreen (auto-answer, spoken, big buttons)
    └─ link: "Not the wearer's phone? Switch to family view"
```

**Connecting the glasses really works like this, and the design must not pretend otherwise:**
1. Tap Connect.
2. Tapy opens the Meta AI app.
3. The user approves Tapy there.
4. The Meta AI app returns to Tapy.
5. Tapy shows the glasses' state.

Bluetooth pairing and the "pairing mode" button on the case are handled by the Meta AI app, never by Tapy.

## 4. What the SDK can and cannot give us (checked in DAT docs v1.1)

| Brief asks for | Possible? | Plan |
|---|---|---|
| Glasses battery, charging | ✅ `batteryLevel`, `chargingState` | Animated battery ring + charging bolt |
| **Case** battery | ❌ not in the SDK | Leave out (never show a made-up value) |
| Worn / folded, temperature | ✅ `donState`, `hingeState`, `thermalLevel` | Status chips; "Glasses are warm, resting the camera" |
| Connected / connecting / disconnected | ✅ `linkState`, registration state | ConnectionPill states |
| "Updating firmware" | ⚠️ only *update required* (`compatibility`) | "Update needed: open Meta AI to update" card with one button. Tapy can't run or show update progress. |
| Searching / pairing radar | ⚠️ no scan API; Meta AI does it | Honest steps: **Open Meta AI → Approve Tapy → Back in Tapy → Ready**, with a calm pulse while waiting for the user to return |
| Failure causes | ✅ partly: registration error, Bluetooth permission, no Meta AI app, update required, not nearby | Specific cause + one fix button + help link |
| "Last synced" | ⚠️ no sync concept | Show "Updated just now / 2 min ago" for device state instead |
| Media import grid | ❌ no gallery access in DAT; standalone capture is beta and can't be published; frames are never stored (privacy rule) | **Leave out.** Not possible and against our privacy rule |
| Find glasses | ❌ no API | Leave out |
| LED brightness, volume, capture settings | ❌ no API | Leave out; offer "Open Meta AI app" for glasses settings |
| Meta AI area | ❌ Meta AI Connector is out of scope (CLAUDE.md) | Use **our own** voice and Awareness instead: an orb for Listening / Thinking / Speaking on the wearer's screen; recent "What's in front of me?" answers as cards |
| Unpair | ✅ `startUnregistration` | Destructive row at the bottom + confirm sheet |
| Quick actions | ✅ what Tapy really does | Family: **Open live view**, Hear alerts, Glasses settings in Meta AI. Wearer: **Start awareness**, What's in front of me?, Call status |

## 5. Problems today

### Visual and consistency
1. **Three visual languages.**
   - GlassesScreen: `UI` tokens, teal accents, its own badge and pulse.
   - GlassesTab: `UI` + `CATEGORY_COLORS` in red, blue and teal.
   - Call screens: navy/green `GlobalColors`.
   - None of them use the new monochrome tokens.
2. **Status is shown three ways:** the GlassesScreen hero badge, GlassesTab's `GlassesStatus` card, and plain status text.
3. **Old-style switch and chips.** GlassesScreen's spoken-alert chips use five different colours for decoration (against the monochrome rule).
4. **No glasses visual anywhere.** It's an Ionicons glasses glyph only.

### Flow and states
5. **Connect has no progress.** Nothing tells the user "we've opened Meta AI, approve Tapy there and come back". When they return, the status just changes.
6. **Not nearby / Bluetooth off / no Meta AI app** are short text lines with no fix action. `Alert.alert` is used for errors.
7. **Update required** is a small text line in the device-state section, easy to miss.
8. **No loading skeleton:** the family watch list shows a spinner. **No offline state:** Open live view simply fails with an error after tapping.
9. **The family can't see any status before calling:** whether the wearer's phone is reachable, or awareness is on. Only the result after tapping. (Backend: there's no presence endpoint today, so the plan won't invent one.)

### Accessibility
10. **Text and announcements are English only.** Most GlassesTab and call-screen text is hard-coded English, and the screen-reader text isn't in `locales`.
11. **Connection changes aren't announced** on the family/settings side ("Glasses connected", "Battery low, 15%").
12. **Rows inside GlassesTab have no role;** `OptionSwitch` uses an RN Switch with a separate label.

### Copy
13. **Copy is mixed:** "Hear watch alerts on my glasses", "Glasses Mode", "Spoken alerts" and "Speaking on glasses" all describe one feature.

## 6. Redesign plan (glasses section only; pairing first)

**Dark-first for this section.** Pending your decision: the Glasses tab, GlassesScreen and calls go dark, like Meta's own app, while the rest of the app stays light. The ink-on-black palette is already AA-tested.

**Monochrome:**
- The "accent glow" is a soft white or ink radial glow.
- Status colours (green/amber/red) are used only for states.

**New components** in `src/design/glasses/`, built on the Phase 2 library:

| Component | What it does |
|---|---|
| `GlassesHero` | SVG glasses illustration on a radial glow. Breathes slowly when connected; dims when not; static with Reduce Motion. |
| `ConnectionPill` | Connected · 78% / Connecting / Reconnecting (soft shimmer) / Not nearby / Update needed. Crossfades between states and is announced. |
| `BatteryRing` | Animated SVG ring + ticking number + charging bolt. Glasses only. |
| `PairingFlow` | Steps Open Meta AI → Approve → Back in Tapy → Ready. Calm pulse while waiting. Success: ring completes, check, glow burst, haptic, auto-advance. Failure: cause + fix button + help. |
| `VoiceOrb` | Our voice and Awareness state: listening / thinking / speaking. Wearer's screen. |
| `GlassesSettings` | Grouped list (Phase 2 ListRow/Toggle): spoken alerts, voice, zones, language, "Glasses settings in Meta AI", Disconnect (confirm sheet). |

**Screens, in order:**
1. Pairing/connection flow and status: GlassesScreen hero + ConnectionPill + all failure states.
2. Glasses tab, family view: hero card per watch with Open live view as the one primary action, skeleton loading, offline state.
3. Glasses tab, wearer view: big Start/Stop, VoiceOrb, scene answers as cards. TalkBack-first.
4. GlassesSettings: merges GlassesScreen's settings, VoiceCard and ZoneAlertsCard into grouped sections.
5. Call screens (family + wearer): restyled to monochrome, with no behaviour change.

**Ground rules:**
- No logic, API or native changes.
- `src/glasses` and `src/awareness` logic and the 62 tests stay untouched.
- Spoken lines and templates don't change.
- All new text goes into `locales` (EN + AR).

**Estimate:** about 3–4 working days for all five steps. Steps 1–3 cover what a demo shows (about 2 days).
