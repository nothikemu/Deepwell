# Rig Bottom

_A light in the window._ A side-view 2.5D survival settlement game about making an obsolete oil
platform into a home: fully modeled 3D with pixel-art textures, seen through a fixed orthographic
camera. **Milestone 2** is playable: the aft bay's air has gone stale and its fan is stopped. Find
out why, make the part, mend it and watch the room breathe again. Then lay cable and pipe, craft,
store water and keep the power up.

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
| Inspect          | Q            | RT             |
| Build mode       | B            | RS             |
| Station overlay  | O            | View           |
| Quick slots      | 1–5, Z/C     | LB/RB          |
| Back, menu       | Esc, P       | B, Menu        |
| Performance view | F3           |                |

In panels: Enter picks up and places, Q moves across, H moves half, X splits, T takes all.
In build mode: arrows or the pointer aim, Enter or click places, Q and E pick the part, R turns,
X takes down, C cancels a waiting job, B leaves. Controller: A places, X takes down, Y turns, LB
and RB pick. Everything rebindable is under Esc → Controls.

Development builds only: F2 collision overlay, F4 jump to just before dusk, F6 return to spawn, F7
step while halted on a failed audit.

## A first shift

1. Walk right to the supply crate and take everything.
2. Climb to Works. At the hand press, make a Braided Lead from two Copper Strands.
3. Press Q and choose the room fan: the inspector shows the route and where it breaks.
4. Stand under the break and interact. When the fan spins, watch the aft bay's gauge and haze.
5. Patch the drip in the fresh pipe with the Dry Patch from the spares chest, or shut the drain
   cutoff at the aft bay's far end and see what happens.
6. Crank the pedal dynamo when the bank runs low.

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
