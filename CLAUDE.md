# Rig Bottom: instructions for Claude Code

The full production brief belongs to the owner and is not in this public repository. If
`docs/BRIEF.md` exists locally, read its sections 01–04 and the current milestone before work;
never copy it into the game bundle. This short file stays short so it can load every session.

## Gate rules

- Eight milestones, each approved by the owner. Current: **M2, awaiting acceptance.** Never start
  the next one without the owner's **next**. A bug report or polish request stays in the current
  milestone. Never fake a passing check or silently redefine completion.
- A direct owner decision overrides a design default. Record it in DESIGN.md with date, rationale,
  alternatives and consequences. Keep TODO.md for tasks, bugs and evidence.

## Architecture rules

- `core`, `content`, `sim`, `app/Session.ts`, `app/Clock.ts`, `app/Commands.ts`: no renderer, DOM,
  wall clock or `Math.random` (ESLint enforces it).
- View and UI read snapshots and events; they change the world only through commands and inputs.
- Fixed 60 Hz ticks; integer subpixel positions; stable string ids; replay must match at any frame
  rate.
- Presentation is Three.js with a fixed orthographic side view (owner decision, 2026-12-24).
- Station air is averaged per room; liquid water is per cell (M2 decision, DESIGN.md).

## Commands

```bash
npm run check
```

```bash
npm run test:browser
```

Docs: DESIGN.md (decisions, rules, map), TODO.md, art/ART_SPEC.md, art/ASSET_LICENSES.md.
