# TODO

## Waiting on the owner

- [ ] Accept Milestone 1, or list changes (stays inside M1).
- [ ] Decide whether the full brief belongs in this public repository (as `docs/BRIEF.md`) or
      the repository becomes private.
- [ ] Check the title before public use ("RigBottom" listing unverified).
- [ ] Play the lap on real hardware with a keyboard and a physical controller; note frame rate from
      the F3 view.

## Known limits (M1)

- Frame rate is only measured under software WebGL here, which says nothing about a real GPU.
  About 280 draw calls and 50k triangles per frame.
- No physical controller was available; gamepad paths are tested with a simulated standard pad.
- Text in HTML panels uses system fonts; no pixel font yet.
- The desktop (Tauri) build is not started.
- A pointer can use fixtures and panels; there is no click-to-walk.

## Deferred by the brief

- M2: utilities, atmosphere, crafting, automation (environment tick slot is reserved).
- M3: diving (gates open), world streaming. M4: crew. M5: hazards. M6: Port Remnant.
- M7: saves and full settings. M8: polish, packaging.

## Verification evidence (2026-12-24, cloud container, Ubuntu 24.04, Chromium, SwiftShader)

- `npm run check`: typecheck, lint, format, 126 unit and replay tests, production build.
- `npm run test:browser`: 11 smoke tests (crate to locker, pointer-only path, resize during split, focus loss, held
  input across panels, simulated controller reconnect, rebinding, three restarts, nested path,
  missing art report, WebGL failure screen).
