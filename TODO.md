# TODO

## Waiting on the owner

- [ ] Accept Milestone 2, or list changes (stays inside M2).
- [ ] Play M1 and M2 on real hardware with a keyboard and a physical controller; note frame rate
      from the F3 view and whether the sounds play.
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

## Deferred by the brief

- M3: diving (gates open), world streaming. M4: crew, crew work queues. M5: hazards, fire, damage.
  M6: Port Remnant. M7: saves and full settings. M8: polish, packaging.

## Verification evidence (2026-12-24, cloud container, Ubuntu 24.04, Chromium, SwiftShader)

- `npm run check`: typecheck, lint, format, 240 unit and replay tests, production build.
- `npm run test:browser`: 13 tests. M1's 11, plus the training scenario by keyboard only and a cable
  laid from the spares chest in build mode, both on the production build.
- §06 fixtures: gas 800/200 forced packet and reverse order; mixing at equal pressure; sealed face
  over 6,000 steps; 70 free marks shared 40/30; 37 marks through a split pipe; separator limit;
  12 against 8, 5, 3 with and without storage; 6 stored from an idle 12; 300/340 to 320.
- 20,000 step closed room and three seeded storms of about 40 builds, removals, turns and repairs
  each, audited after every environment step.
