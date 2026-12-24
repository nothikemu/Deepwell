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

### 2026-12-24: Milestone 2 authorised (owner: "Continue")

The owner answered the M1 handoff with "Run it at 00:00", then "Continue". "Continue" was read as
**next**: M1 is treated as accepted, with no playtest report yet, and M2 began. M3 waits for
**next**.

### 2026-12-24: Milestone 2 choices

| Choice                                                                                                 | Why                                                                                     | Alternative rejected             | Consequence                                                                                                                       |
| ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Air is one well-mixed volume per room (Works, Aft bay, Habitation)                                     | §06.1 allows room averaging; cell-by-cell pressure moves too slowly for a fan to matter | Per-cell transport with a solver | No gradients inside a room. The transport rule still passes the §06.3 fixtures cell by cell; M5 leaks or fire may need cells back |
| Loose water stays per cell                                                                             | Pools and wading have to be seen                                                        | Room water level                 | Water falls and levels, and slows walking above 350 marks                                                                         |
| Environment step every 9 ticks, five a calendar minute                                                 | Power rates read as "units a minute"; 600 units lasts hours, not seconds                | Units per 10 Hz step             | Settlement is within 0.15 s of a switch                                                                                           |
| Power stored in twenty-fifths; the lamp draws 0.2 a minute                                             | A "harmless lamp" at 1 a minute drained the bank in six real minutes                    | Lamp at 1                        | The fan is the load that matters                                                                                                  |
| Forward bulk flow is 1/4 of equalising per step                                                        | A room settles in about half a minute                                                   | §06.3's starting 1/8             | Tunable in `bulkAmount`                                                                                                           |
| A fan pauses at pressure index 125 (sealed bay) or 75 (starved) and asks for no power                  | §06.2 and §13.5: a jammed machine returns its supply                                    | Pumping without limit            | A shut vent shows as "Paused" with the way out                                                                                    |
| The M1 service shutter became the aft bay's bulkhead door; it opens as you reach it and seals behind   | Keeps the M1 lap intact while the bay stays sealed                                      | A manual door                    | Can be latched open                                                                                                               |
| Building, repair and dismantling are work the watchkeeper does in person; parts are used on completion | §05 "consume a real part only when finished"; crews arrive in M4                        | Instant placement                | Orders queue and wait for someone to stand by                                                                                     |
| Repairs: cable takes a Braided Lead, pipe a Dry Patch, command wire a Signal Fork                      | The starting copper makes the first lead                                                | Replace the segment              | The training loop uses the M1 crate                                                                                               |
| Cable and pipe parts stack to 50                                                                       | They are parts, not the ledger's "empty kits"                                           | 5                                | Machine kits still stack to 5                                                                                                     |
| Wind Crown, Deck Pump, intake, scrubber, condenser and separator machines are not in M2                | Nothing in the M2 scenario uses them; no recipe ships without a working machine         | Placeholder kits                 | The separator rule is tested; the machines come with their systems                                                                |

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

- **Clock:** 60 Hz motion ticks, environment step every 9th, calendar minute every 45 ticks, 1,440
  minute day (18 real minutes), start 06:00. Catch-up of 8 steps per frame, 0.2 s elapsed clamp,
  discarded time recorded.
- **Environment step** (§06.2 order): openings, automation, power, water, gas, breathing and bilge,
  heat, sensors. In development each step is audited; a number that does not add up pauses the
  world, keeps the last ten commands and offers a single step (F7).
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

## The Milestone 2 station (authored in `src/content/station.ts`)

| Room       | Columns | Rows  | Starting air (oxygen, carrier, methane, sulfide, vapour) |
| ---------- | ------- | ----- | -------------------------------------------------------- |
| Habitation | 18–77   | 17–22 | 22%, 78%                                                 |
| Works      | 22–56   | 24–29 | 22%, 78%                                                 |
| Aft bay    | 57–73   | 24–29 | 15%, 78%, 2%, 1%, 4%                                     |

Openings: the bulkhead door at column 57, the ladder hatches (open only while someone climbs
through), the floor vent at column 58 (lets pressure out) and the aft fan's duct. Power: bank and
dynamo in Works, cable along the wall to the fan and up to the lamp; one length is broken at column
55 (the training fault). A command wire runs from the aft gauge to the fan. Fresh water runs from a
cask to an aft basin past a pinhole; floor grate and basin drain overboard. The strainer catches a
bundle at each dawn and rain tops up the cask.

Simulation modules: `atmosphere`, `thermal`, `fluids`, `networks`, `automation` and `crafting` are
rules with no knowledge of the rig; `station` holds state, the step, work orders, inspection and
the audit.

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
| Play, including the overlays   | Runs                                                   |
| Pack, locker, crate, chest     | Paused                                                 |
| Hand press, workbench          | Paused                                                 |
| Inspection, station overview   | Paused; "Run a minute" advances it                     |
| Build mode                     | Paused for planning                                    |
| Pause menu, settings, controls | Paused; warnings stay readable                         |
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

## Milestone 2 gate

| Requirement (§05)                                                   | State                                                |
| ------------------------------------------------------------------- | ---------------------------------------------------- |
| Power, atmosphere, rooms, pressure, heat, containers, pipes, cables | Done                                                 |
| Source, battery, fan, vent, gauge, harmless lamp                    | Done                                                 |
| Trace gases, controlled fault, isolated recovery route              | Done                                                 |
| Build, rotate, inspect, isolate, dismantle                          | Done                                                 |
| Source to sink path and first broken edge                           | Done (power, command wire, fresh water, drain, lamp) |
| Recipe search, reservations, cancel, full output                    | Done                                                 |
| Repair that consumes a part when finished                           | Done                                                 |
| Training scenario                                                   | Done, scripted in unit and browser tests             |
| §06 reference fixtures, long closed room replay                     | Done                                                 |
| Sever, drain storage, restart by hand, block drain, cap leak        | Done (tests)                                         |
| Real hardware                                                       | Not tested                                           |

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
