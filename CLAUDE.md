# Rig Bottom: instructions for Claude Code

The full production brief belongs to the owner and is not in this public repository. If
`docs/BRIEF.md` exists locally, read its sections 01–04 and the current milestone before work;
never copy it into the game bundle. This short file stays short so it can load every session.

## Gate rules

- Eight milestones, built in order. The owner waived the per-milestone stop on 2026-12-24 ("Finish
  all the milestones tonight"): M3 to M8 run without waiting for **next**. Never create an M9. A
  bug report or polish request stays in the current milestone. Never fake a passing check or
  silently redefine completion; report what each milestone leaves out.
- The repository is public. Ledger names and numbers may go in; the brief's prose does not. Write
  original dialogue and story text.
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
- Sea terrain is a pure function of the seed; store only edits (dug cells, switches), never
  generated cells. Keep the guaranteed route cut last.
- Crew tasks claim what they use through leases; every path that drops a task goes through
  `release`, which returns unused food and water.
- A save holds the whole world except floors and walls. A change to saved shapes needs a schema
  bump, a migration and a frozen fixture; round trips must stay tick for tick.
- Physical trouble (fire, breaches, wear, sealed doors) changes station state only through the
  environment step, with a ledger entry for every gain and loss; each incident is logged as cause,
  warning, decision, recovery.

## Commands

```bash
npm run check
```

```bash
npm run test:browser
```

```bash
npm run content:check
```

```bash
npm run bench
```

Desktop: `npm run desktop:build`, and `cargo test` inside `src-tauri`.

Docs: DESIGN.md (decisions, rules, map), TODO.md, RELEASE.md, art/ART_SPEC.md,
art/ASSET_LICENSES.md.
