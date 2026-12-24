# Rig Bottom

_A light in the window._ A side-view 2.5D survival settlement game about making an obsolete oil
platform into a home: fully modeled 3D with pixel-art textures, seen through a fixed orthographic
camera. **Milestone 1** is playable: walk the station, take salvage from the crate, stash it in your
locker, switch the lamps and watch a day turn.

"Rig Bottom" is a working title.

## Run

Needs Node 22.12+ (tested with 22.24) and a browser with WebGL 2.

```bash
npm ci
```

```bash
npm run dev
```

Then open the printed address. For a production build: `npm run build` then `npm run preview`.

## Controls

| Action           | Keyboard     | Controller     |
| ---------------- | ------------ | -------------- |
| Walk             | A D / ← →    | Stick or D-pad |
| Climb            | W S / ↑ ↓    | Stick or D-pad |
| Hop              | Space        | A              |
| Interact         | E (or click) | X              |
| Pack             | Tab          | Y              |
| Hand lamp        | L            | LT             |
| Quick slots      | 1–5, Z/C     | LB/RB          |
| Back, menu       | Esc, P       | B, Menu        |
| Performance view | F3           |                |

In panels: Enter picks up and places, Q moves across, H moves half, X splits, T takes all.
Everything rebindable is under Esc → Controls.

Development builds only: F2 collision overlay, F4 jump to just before dusk, F6 return to spawn.

## A first lap

1. Walk right to the crate and take the offcuts.
2. Climb down the ladder to the mess and switch the lamp.
3. Climb to Works and stow half the offcuts in your locker.
4. Take the far ladder to the boat landing and read the sign on a dive gate.
5. Come back up and wait for the windows to light.

## Scripts

| Script                              | What it does                                        |
| ----------------------------------- | --------------------------------------------------- |
| `dev`, `build`, `preview`           | Vite                                                |
| `typecheck`, `lint`, `format:check` | Static checks                                       |
| `test`, `test:watch`                | Unit and replay tests (headless, no renderer)       |
| `content:check`                     | Deck plan and item registry validation              |
| `test:browser`                      | Playwright smoke tests against the production build |
| `check`                             | Everything above except the browser tests           |

## Layout

`src/core`, `src/content`, `src/sim` and `src/app/Session.ts` are the game and know nothing about
graphics. `src/view` draws it with Three.js, `src/ui` is HTML. Design notes are in
[DESIGN.md](DESIGN.md), open items in [TODO.md](TODO.md), art in [art/](art/ART_SPEC.md).
