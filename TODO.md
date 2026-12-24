# TODO

## Waiting on the owner

- [ ] Play M1 to M8 on real hardware with a keyboard and a physical controller; note frame rate
      from the F3 view, whether the sounds play, how diving feels, whether the crew read as people,
      whether trouble feels fair, whether the town is worth the trip and whether the three big
      encounters read.
- [ ] Decide the content target in [RELEASE.md](RELEASE.md): write the rest of the ledger and the
      incident library, or cut them to what ships.
- [ ] Decide whether the full brief belongs in this public repository (as `docs/BRIEF.md`) or
      the repository becomes private.
- [ ] Check the title before public use ("RigBottom" listing unverified).

## Known limits (M2)

- Frame rate is only measured under software WebGL here (about 3 fps), which says nothing about a
  real GPU. 307 to 345 draw calls and about 54k triangles per frame (M1: about 280 and 50k).
- No physical controller was available; gamepad paths are tested with a simulated standard pad.
  Recipe search needs typing; a controller browses the list instead.
- Air has no gradient inside a room. Incidents E066–E085 are not in yet (incident library, later).
- Sea water intake, salt separation, condensation, scrubbing, wind and pumps have no machines yet.
- A build job waits until the watchkeeper stands near it; there is no walk-to-work.
- The development halt keeps the tick, the message, the last ten commands and the totals from the
  last good audit, not a full snapshot of the step before.
- Draining the bank by play takes minutes of forced running; shutting the cutoff is quicker.
- Text in HTML panels uses system fonts; no pixel font yet.
- The desktop (Tauri) build is not started.

## Known limits (M3)

- No creature behaviour: fish swim in loops and can be noted, not caught; the comb crab, grazers,
  rays and Porter of the field sheets are not in (wildlife arrives with M5).
- Deposits are finite: nothing regrows after quiet dawns, and there are no salvage contracts yet.
- Field sheets are followed in shape and challenge; scripted flavour beats (a tapping chain, a
  crate that settles) are not staged.
- Field traces are collected as items; their dialogue threads are not written.
- A tap of the kick key is the only swim burst; there is no grab or ledge climb under water.
- Far chunks are dropped and rebuilt on demand; no worker thread, so a very fast descent could
  hitch on a slow machine (not measured on real hardware).

## Known limits (M4)

- About 200 original lines. No multi-turn conversations, friendship scenes or branching (M6).
- Schedules are fixed; there is no editor or next-day conflict preview.
- DOREEN has one view of the station, not a sensor coverage map. Bean uses the crew's routes.
- A resident's waiting reason names the place; it is not a clickable destination.
- Pantry food never ages; only counter portions spoil. No chilling.
- Beds have no temperature band; the tank has aeration but no water quality, and fish can't be
  released where they were caught.
- Unattended, meals thin out after about nine days. Netting, the tank and planting keep it going.
- One person pedals for much of most days until the tide wheel turns.

## Known limits (M5)

- One animal in one place. No injuries to the watchkeeper beyond lost air.
- The director knows storms and the rival only; none of the §14 incident cards yet.
- Difficulty settings (Harbor, Watch, Blackwater) wait for M7.
- Fire spreads only between listed fuel spots; no structural collapse or gas explosions.
- Storms damage seams and cables, not roofs, lamps or the tank.
- Balance is untested by a person: storm frequency, wear rate and breach speed are first guesses.

## Known limits (M6)

- Two short scenes per person; no heart-eight visits, joint projects or relationship routes.
- Five requests, repeatable once a season. No surveys of places, only of fish.
- Port Remnant has no ramps, weather of its own or townspeople walking between stops.
- Town people use one greeting and two idle lines each.
- Signal paddle and skiff deferred; the boat is the only crossing.

## Known limits (M8)

The release list is in [RELEASE.md](RELEASE.md). Code-level notes:

- Text extraction for translation is not started (`src/ui/*.ts`, `src/ui/messages.ts`, sim notes).
- The first watch notes read their keys when shown, so rebinding mid-note updates on the next one.
- `tests/bench` times the simulation only; there is no automated frame time capture.
- The desktop save store has no export dialog and no import of files by path.

## Known limits (M7)

- One volume control, not the six buses; audio stays placeholder cues.
- No build ghost in the world: decks are chosen from a list, the scaffold appears once queued.
- No hold-to-toggle option; colour vision is a preview filter, not alternative art.
- Saves are tested against memory and the browser's IndexedDB, not against a real full disk or a
  desktop filesystem.
- Encounters are short patterns; the warden crab and the three share simple movement.

## Deferred by the brief

- After M8: see RELEASE.md, "Before a release".

## Verification evidence (2026-12-24, cloud container, Ubuntu 24.04, Chromium, SwiftShader)

M8:

- `npm run check`, `npm run test:browser`, `npm run content:check`, `npm run bench` and
  `cargo test` in `src-tauri`.
- Installed `.deb` driven by synthetic input under Xvfb with no network: start, save, export,
  reinstall, load. It found the export failing on a profile with no Downloads folder (fixed).
- Milestone 7 build's browser save loaded by this build; it found an empty first-watch box on loaded
  stations (fixed).

M7:

- `npm run check`: typecheck, lint, format, unit and replay tests, production build.
- `npm run test:browser`: 21 tests, adding save, load, export, autosave carry-on and settings.
- The M7 gate tests: seven half-done states round trip and stay in step for 600 ticks; cut writes,
  no space, future schema, stale writer, bad files and a frozen version 1; invalid placement, a
  wet bank moved; a project finished and one declined across seasons; all three encounters.

M6:

- `npm run check`: typecheck, lint, format, 324 unit and replay tests, production build.
- `npm run test:browser`: 19 tests, adding a round trip to Port Remnant with a purchase.
- The M6 gate tests: a night crossing, held for news and turned back, the squall and last boat, exact
  trades, stale quotes, market days, no profit loops, delivery at closing, a reload mid scene, a
  festival light. A day trip replayed at two frame rates.

M5:

- `npm run check`: typecheck, lint, format, 306 unit and replay tests, production build.
- `npm run test:browser`: 18 tests, adding the muster and a wedged door.
- The M5 gate tests: bank drowned then dried, a sealed fire, a cut evacuation route, a rescue that
  waits for a way through, four squall days with the aft bay shut, worn fan and drill, a rival and
  the crab. A storm and fire replayed at two frame rates.

M4:

- `npm run check`: typecheck, lint, format, 290 unit and replay tests, production build.
- `npm run test:browser`: 17 tests, adding the crew board, a direct order, an unaided meal and the
  grow beds and counter.
- Two seven day runs under different priorities, checked every half hour for single claims, needs
  in range and balanced station ledgers; a crew day replayed at two frame rates.

M3:

- `npm run check`: typecheck, lint, format, 275 unit and replay tests, production build.
- `npm run test:browser`: 15 tests, adding a keyboard dive (plan, swim, chart, sound, climb out)
  and a rescue called from the pause menu.
- Generation checked on seeds 1, 6, 11, 42 and 99; dive replays match at three frame schedules.
- Screenshot tour of all ten fields, the planner, chart and pause menu under software WebGL.

M2:

- `npm run check`: typecheck, lint, format, 240 unit and replay tests, production build.
- `npm run test:browser`: 13 tests. M1's 11, plus the training scenario by keyboard only and a cable
  laid from the spares chest in build mode, both on the production build.
- §06 fixtures: gas 800/200 forced packet and reverse order; mixing at equal pressure; sealed face
  over 6,000 steps; 70 free marks shared 40/30; 37 marks through a split pipe; separator limit;
  12 against 8, 5, 3 with and without storage; 6 stored from an idle 12; 300/340 to 320.
- 20,000 step closed room and three seeded storms of about 40 builds, removals, turns and repairs
  each, audited after every environment step.
