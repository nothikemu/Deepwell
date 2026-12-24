# Release report: 0.8.0 (Milestone 8)

**Recommendation: not ready for public release.** It is a playable build for the owner to test. The
reasons: nobody has played it on real hardware, the frame rate has never been measured on a GPU,
large parts of the planned content are not written (no incident stories, a third of the recipes),
audio is placeholder and text can't be translated yet.

## Platforms

| Target                    | State                                                                     |
| ------------------------- | ------------------------------------------------------------------------- |
| Web, Chromium             | Tested headless with software WebGL: the browser suite against production |
| Web, Firefox and Safari   | **Not tested**                                                            |
| Linux desktop (`.deb`)    | Built and run on Ubuntu 24.04 under a virtual display, software rendering |
| Windows and macOS desktop | **Not built, not tested**                                                 |
| Physical controller       | **Not tested** (a simulated standard pad only)                            |
| Real GPU, any platform    | **Not tested**                                                            |

A working web build does not certify a native package, and the reverse.

## Checks run on this build

- `npm run check`: typecheck, lint, format, unit and replay tests, content audit, production build.
- `npm run test:browser`: the Chromium suite, including a nested-path deployment, focus loss,
  resize, controller reconnect, missing art, no WebGL, save and load, and the quiet settings.
- `cargo test` in `src-tauri`: the desktop save store (backup, interrupted write, slot names,
  export).
- Desktop package, by hand with synthetic input: offline start on a fresh profile, save, export,
  reinstall over itself, load.
- Web upgrade: a save and autosave made by the Milestone 7 build were loaded by this build on the
  same origin with position and station name intact. Frozen version 1 and Milestone 7 saves load in
  the unit tests.
- Two clean web builds produced byte-identical files. Desktop reproducibility was **not** checked.
- Neither package contains the brief, tests or keys.

## Performance

Simulation time per tick, two minutes of play per capture after warm-up, on a 4-core Xeon at
2.10 GHz (`npm run bench`). The budget is 3 ms; 2 to 15 ticks of 7,200 per capture go over it.

| Capture                                                 | p99     | Worst   |
| ------------------------------------------------------- | ------- | ------- |
| Harbor Dawn (first lap)                                 | ~1.2 ms | ~5 ms   |
| Full House (crew, squall, fire, shift change)           | ~1.7 ms | ~4.5 ms |
| Deep Return (swimming across chunks)                    | ~1.4 ms | ~4.5 ms |
| Late save (27 deck pieces, 36 keepsakes, fires, squall) | ~1.2 ms | ~3.5 ms |

Draw calls per frame on the station: about 450 at the start and 480 with the deck fully built out
(both cut from 590 and 790 during this milestone). Sea about 75, town about 160. Web bundle 1.1 MB
before compression, `.deb` 2.5 MB. **Frame rate is unknown**: software rendering here says nothing
about a GPU.

## Content against the targets

| Release target                     | In the build              | Notes                                                               |
| ---------------------------------- | ------------------------- | ------------------------------------------------------------------- |
| 600 items                          | 395 (205 missing)         | 9 defined but unreachable, 26 refined goods with no use yet         |
| 364 fabrication bills              | 123                       |                                                                     |
| 10 field sheets                    | 10 regions                | Scripted flavour beats not staged                                   |
| 30 plant varieties with seed       | 30                        |                                                                     |
| 40 aquatic species                 | 40                        | 3 are protected and can't be netted (disabled by design)            |
| 30 meals                           | 30                        |                                                                     |
| 30 decorations                     | 0 of the lived-in details | 36 port goods can be put on show instead                            |
| 39 machine kits                    | 4                         |                                                                     |
| 50 branching stories, 250 beats    | **0**                     | Squalls, cable faults, wear and the crab happen from the simulation |
| 7 banks of 150 ambient cues        | about 280 spoken lines    |                                                                     |
| 9 town contacts with 2 scenes each | 9 and 18                  |                                                                     |

Missing items by ledger section: placeable machines 35, mountable upgrades 40, building kits 38,
field supplies 37, lived-in details 30, utilities 25. Unreachable: the tools I124–I126 and
I145–I147 (no source) and the protected fish. `npm run content:check` prints the table.

## Known issues

- Assets are procedural and provisional; no art pass against an approved standard.
- Audio is a handful of synthesised cues on master, effects and warnings levels. No music,
  ambience or voice, so no buses for them.
- Interface and message text is written inline in the code (roughly 800 strings). A translation
  needs an extraction pass first.
- Colour vision is a preview filter, not alternative art. No hold-to-toggle option.
- The first hour has not been played by a person. Balance (storm rate, wear, breach speed, prices,
  crew workload) is first guesses.
- Encounters are short movement patterns. One rival animal. No injuries.
- A build job waits until someone stands near it.
- Saves have not been tried against a really full disk.
- The desktop export goes to the Downloads folder without asking where.

## Rights

Textures, icons, models, sounds and the app icon are made in code for this project; Three.js and
Tauri are MIT or MIT/Apache-2.0. Details in [art/ASSET_LICENSES.md](art/ASSET_LICENSES.md).
Nothing has been published, signed or uploaded to a store.

## Before a release

1. Play the first hour on a real machine with keyboard and controller and record the frame rate.
2. Decide the content target: write the rest, or cut the ledger to what ships.
3. Try the web build in Firefox and Safari, and build and test Windows and macOS packages.
