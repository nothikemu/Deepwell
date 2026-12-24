# Rig Bottom

_A light in the window._ A side-view 2.5D survival settlement game about making an obsolete oil
platform into a home: fully modeled 3D with pixel-art textures, seen through a fixed orthographic
camera. **Milestone 8** is playable, as a test build (see [RELEASE.md](RELEASE.md) for what it lacks): five people, a cat and the station's own voice live aboard. They
grow, cook, eat, sleep and tell you why. Squalls open seams, cables part, machines wear and a crab
guards its patch. A boat crosses to Port Remnant, where nine people trade, ask favours and throw a
festival each season. The station can be named, built on and saved, and three big things wait below
for anyone who wants them. Go over the side for ten fields of salvage, fire sea iron
in the kiln and hang a tide wheel at the landing.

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

The desktop build needs Rust and, on Linux, the WebKitGTK 4.1 development packages listed in the
[Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

```bash
npm run desktop:build
```

The `.deb` lands in `src-tauri/target/release/bundle/deb/`. It is unsigned. Saves live in the app's
data folder; exports go to Downloads. New stations show three "first watch" notes, which Esc can
hide.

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
| Dive chart       | M            | View, below    |
| Crew board       | K            |                |
| Quick slots      | 1–5, Z/C     | LB/RB          |
| Back, menu       | Esc, P       | B, Menu        |
| Performance view | F3           |                |

Under water: move to swim (diagonals too), Space kicks, E acts (cut loose, take, throw a lever,
climb out), B sets an anchor on rock, Q sounds the rock for finds, M opens the chart and Esc offers
a rescue.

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

## A first dive

1. Go down to the boat landing by the right-hand ladder and walk to the west gate. E opens the
   planner; "Go down" starts.
2. Swim to a glinting find in the rock and press E. The bar shows air; the yellow tick is what the
   way home should take.
3. Climb out at the gate. A rescue instead costs an hour and leaves this dive's salvage in a bundle.
4. Mend the fan cable, then build a second storage bank: one bank cannot run the kiln on the
   weather deck.

## Living aboard

- Walk up to anyone and press E to see what they're doing, why, what they passed over, and to give
  them a direct order or protect their next break. K opens the crew board: priorities and DOREEN's
  log.
- The grow beds are on the weather deck, the galley counter and pantry in the habitation, the brood
  tank in Works. Net fish below to stock it.
- The kitchen runs without you. Keep seed, water and fish coming or meals thin out after a week or
  so.

## When things go wrong

- The corner shows alerts and the next squall. Stay out of the water while one blows.
- Walk up to fire, a leaking seam or a puddle and press E. Press E on the aft door to latch it,
  again to wedge it shut (smothers fire and holds back water), again to release it.
- K opens the crew board: sound the muster, read the incident record.
- Worn machines: inspect (Q) and service them with a cloth roll or bearing grease.
- Below, the warden crab ignores a dark lamp, sleeps at slack water and will take a fish.

## Port Remnant

- The boat gate is at the east end of the landing. The planner shows arrival, who's on duty and the
  forecast; no fare either way. Last boat home at 21:00.
- Ashore, E talks and trades. M shows the map: who is where, and when.
- Requests and the public ledger are on the boards by the stalls.

## Keeping it

- Esc, then "Save and load": an autosave and three slots, with export and import.
- Esc, then "The station and its projects": name it, take up or set aside the three ambitions,
  build on the open decks and put keepsakes up where you stand.
- Settings hold difficulty (Harbor, Watch, Blackwater), contrast, colour preview, volume with
  separate effects and warnings, stick dead zone, left-handed keys and a reset that leaves saves
  alone.

## Scripts

| Script                              | What it does                                        |
| ----------------------------------- | --------------------------------------------------- |
| `dev`, `build`, `preview`           | Vite                                                |
| `typecheck`, `lint`, `format:check` | Static checks                                       |
| `test`, `test:watch`                | Unit and replay tests (headless, no renderer)       |
| `content:check`                     | Content integrity and the count against the ledger  |
| `test:browser`                      | Playwright smoke tests against the production build |
| `check`                             | Everything above except the browser tests           |
| `bench`                             | Simulation time for four repeatable captures        |
| `desktop`, `desktop:build`          | Tauri window and Linux package                      |

## Layout

`src/core`, `src/content`, `src/sim` (the crew in `src/sim/crew`, the sea in `src/sim/dive`,
trouble in `src/sim/hazard`, town in `src/sim/town`, saves in `src/sim/save`) and
`src/app/Session.ts` are the game and know nothing about
graphics. `src/view` draws it with Three.js, `src/ui` is HTML. Design notes are in
[DESIGN.md](DESIGN.md), open items in [TODO.md](TODO.md), art in [art/](art/ART_SPEC.md).
