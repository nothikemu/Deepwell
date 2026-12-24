# Rig Bottom: working design

A side-view survival settlement game about making an obsolete oil platform into a home. This file
keeps the constraints in force and the decisions taken. The full production brief is the owner's
document and is not committed (see Repository below).

## Decisions

### 2026-12-24: true 3D with a fixed side view (owner)

The owner asked for true 3D with a fixed side-view orthographic camera, fully modeled characters,
environments and machinery with pixel-art textures, dynamic lighting, real-time shadows,
reflections and volumetrics, using Three.js instead of Phaser if needed.

- **Chosen:** Three.js 0.188 (WebGL 2) for presentation. Simulation and gameplay rules are
  unchanged and renderer-independent. UI is HTML over the canvas.
- **Rejected:** Phaser 3.90 (2D; 3.90 is its last planned 3.x release) and Phaser 4 (2D).
- **Consequences:** shadows and lighting are real; models are built in code from primitives; the
  brief's Phaser-specific tickets (5) are met by Three.js. Desktop packaging must validate WebGL 2
  in the Tauri webview.

### 2026-12-24: Milestone 1 authorised (owner: "Build the game…", "Continue, full creative freedom")

Milestone 1 only. M2 and later wait for the owner's **next**.

### 2026-12-24: title

Rig Bottom is retained until the owner picks another. Alternatives: **Window on the Shelf**
(quieter) or **Saltlight Station** (clear place name). Before any public use: a web search surfaced
a gg.deals listing for a game called "RigBottom" (not opened or verified), and DeepWell is an
existing games company, so `deepwell` stays an internal identifier only.

### 2026-12-24: design choices made under creative freedom

| Choice                                               | Why                                                                     | Change it in                           |
| ---------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------- |
| Camera pitched 8° down                               | Deck tops and contact shadows read as 3D while it stays a side view     | `CAMERA_PITCH`, `src/view/GameView.ts` |
| Smooth 3D render by default, Crisp pixels option     | Modeled forms show; pixel textures stay chunky                          | Settings menu                          |
| 14-tick pause at floors passed on a ladder           | Stopping at a middle floor needed ±5 px timing without it               | `STATION_HOLD_TICKS`                   |
| Station step-off range 5 px                          | Same reason                                                             | `STATION_SNAP_PX`                      |
| Visible upper beacon switch                          | The deck table names an upper switch                                    | `src/content/deck.ts`                  |
| Placeholder foley synthesised at run time, captioned | The brief wants a click on transfer; no authorised audio tool; no music | `src/audio/Cues.ts`                    |

## Player-experience rules in force

- Watch difficulty by default; nothing in M1 can harm, strand or lose anything.
- No fake NPCs, alarms or ocean simulation. Decorative machinery never pretends to report values.
- Every refusal that matters says what to do next.
- Walkable edges always show a two pixel lip and stay readable at the darkest hour.

## Architecture

```
core  <-  content  <-  sim  <-  app (Session)  <-  app/bootstrap
                                                   |-- view  (Three.js, read only)
                                                   |-- ui    (HTML, submits commands)
                                                   |-- input, audio, platform
```

`core`, `content`, `sim` and `Session` import no renderer, DOM, clock or `Math.random`; ESLint
enforces it. `Session` owns the world, command queue, fixed scheduler and subscriptions.

- **Clock:** 60 Hz motion ticks, environment slot every 6th (unused until M2), calendar minute every
  45 ticks, 1,440 minute day (18 real minutes), start 06:00. Catch-up of 8 steps per frame, 0.2 s
  elapsed clamp, discarded time recorded.
- **Units:** 1 cell = 16 px. Positions are integers with 3,600 subpixels per pixel, so every
  movement constant is exact per tick.
- **Commands:** interaction and lamp presses are inputs stamped to a tick; inventory actions are
  commands with a sequence number and tick. Replaying inputs plus commands reproduces the state at
  any frame rate.
- **World:** 96 × 48 cells, positive y down, chunks of 32 × 32 with floor division. Sea level at
  row 38.

## Deck plan (authored in `src/content/deck.ts`)

| Surface      | Floor row | Columns |
| ------------ | --------: | ------: |
| Beacon walk  |         9 |   35–62 |
| Weather deck |        16 |   12–83 |
| Habitation   |        23 |   18–77 |
| Works        |        30 |   22–73 |
| Boat landing |        36 |   66–86 |

Ladders: column 39 (9, 16, 23, 30) and column 69 (16, 23, 30, 36). Spawn column 31, weather deck.
Crate 34, habitation switch 43 and lamp 44, locker 51 (Works), beacon switch 48. Locked dive gates
at columns 65 and 87 close the water edge until M3.

## Movement and input rules

Walk 92, climb 64, ground accel 780, braking 950, gravity 680, terminal 230, hop 140 px/s. Hitbox
10 × 23. Coyote and buffer 6 ticks. The hop peaks about 13 px: cosmetic by design, never enough to
clear a cell or pass a hatch.

- Left + right is neutral; up + down is neutral.
- Climb wins over hop at a ladder. Hop and sideways are ignored on a ladder except at a floor.
- Releasing between floors leaves you hanging; releasing within 5 px of a floor steps off.
- Anything held through a panel, focus loss or controller reconnect is ignored until released.

## Screens and pause

| Screen                         | World time                                             |
| ------------------------------ | ------------------------------------------------------ |
| Play                           | Runs                                                   |
| Pack, locker, crate            | Paused                                                 |
| Pause menu, settings, controls | Paused                                                 |
| Window blurred or tab hidden   | Paused; held input cleared; pending transfer cancelled |

## Presentation

- Palette ramps from the brief (`PALETTE`, `src/view/textures/paint.ts`); signal red, yellow and
  teal only for things that mean something.
- Textures are painted in code at 16 texels per cell with normal maps; replacement path in
  `art/ART_SPEC.md`.
- Layers: backdrop (sky 0.04, coast 0.12, offshore rigs 0.27, boat 0.2 parallax), station, near
  cables (1.08, fading over the player), post effects (water, bloom, grade).
- Reduced motion: no look-ahead or parallax easing, calmed sway, still beacon, no motes or gulls.

## Milestone 1 tickets

| Batch                   | Tickets | State                                                |
| ----------------------- | ------- | ---------------------------------------------------- |
| A running shell         | 1–5     | Done (Three.js in place of Phaser)                   |
| B state before scenery  | 6–10    | Done                                                 |
| C first lap             | 11–15   | Done                                                 |
| D interaction and stock | 16–20   | Done                                                 |
| E day changes           | 21–25   | Done                                                 |
| F evidence              | 26–30   | Done, except real hardware and a physical controller |

## Baseline and verification

Baseline on 2026-12-24: empty repository, no commits. Gate commands:

```bash
npm run check         # typecheck, lint, format, unit and replay tests, production build
npm run test:browser  # Playwright smoke tests against the production build
```

## Repository

`github.com/nothikemu/Deepwell` is **public**. The full production brief (with its dialogue and
catalogs) is deliberately not committed; `docs/BRIEF.md` is git-ignored so a local copy cannot be
published by accident.
