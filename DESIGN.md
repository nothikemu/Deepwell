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

### 2026-12-24: all remaining milestones in one run (owner: "Finish all the milestones tonight")

The owner replaced the eight separate approval gates with one run through M3 to M8. Revised plan:
build the milestones in order, each as a playable, tested and pushed slice with its §05 gate tests;
commit and push after each; report what each leaves out instead of calling its content complete.

- **Rejected:** stopping at each gate (contradicts the instruction); jumping to later milestones
  first (each depends on the one before).
- **Consequences:** no human playtest between milestones, so feel problems in diving or crew
  behaviour carry forward. Full content counts (600 items, 250 story beats, about 1,050 ambient
  lines) and a signed native build are not tonight's work.
- **Public repository:** ledger names and numbers are adopted as content; dialogue and story prose
  are written new rather than copied from the brief.

### 2026-12-24: Milestone 3 choices

| Choice                                                                                      | Why                                                                   | Alternative rejected             | Consequence                                                                             |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------- | --------------------------------------------------------------------------------------- |
| One cell of depth reads as one metre; the sea is 96 x 660 cells                             | §12 gives field depths in tiles                                       | A separate depth scale           | B10 ends at the bedrock floor                                                           |
| Terrain is generated from the seed; only dug cells and switches are stored                  | Returning to a changed cave costs nothing and unloading loses nothing | Saving generated chunks          | Generator changes would reshape old saves; M7 must version the generator                |
| A route 5 cells wide is cut through all ten fields after every set piece                    | Connectivity holds by construction for any seed                       | Checking and retrying generation | No field can be sealed; side rooms hold the gated finds                                 |
| Loan suit, pick and reel stand in for anything not owned; the best item in the pack is used | A first dive should not need a shopping trip                          | Equip slots                      | No equipment screen                                                                     |
| Swimming is eight directions at a steady speed; the kick is optional                        | No rapid presses (§05 accessibility)                                  | Stroke rhythm                    | Cold and cargo, not reflexes, set the pressure                                          |
| The way-home estimate searches water already seen and adds a quarter                        | An estimate that assumes unseen water would lie                       | Straight line distance           | "Way home unsure" until a way has been seen, and always in the Exchange's quiet zone    |
| A rescue costs an hour and bundles only this dive's salvage at the last safe spot           | §05 keep tools and records; losing them would end a save              | Losing the pack                  | Bundles stay until fetched                                                              |
| The kiln and precision table draw the ledger's 8 and 5 units a minute, only while worked    | §13.5                                                                 | Cutting the kiln to fit one bank | One bank moves 6, so the kiln needs a second bank or the tide wheel; inspection says so |
| The kiln and tide wheel sit on the far side of the broken cable                             | The repair comes first                                                | A separate supply                | Mend the fan cable before firing anything                                               |
| Socket key, net wand and signal paddle have items but no recipes yet                        | No recipe ships without a working tool                                | Craftable placeholders           | They return with wear (M5), brood tanks (M4) and the town skiff (M6)                    |
| Under water the build, inspect and overlay keys mean anchor, sounding and chart             | No new keys to learn beyond M                                         | Separate dive bindings           | The hint line changes below the surface                                                 |

### 2026-12-24: Milestone 8 choices

| Choice                                                                   | Why                                                              | Alternative rejected               | Consequence                                                       |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------- | ---------------------------------- | ----------------------------------------------------------------- |
| Tauri 2 shell with its own five save commands and no plugins             | Brief's preference; narrow file access                           | Electron; the filesystem plugin    | Only four fixed slot names reach the disk                         |
| Linux `.deb` only                                                        | It's the platform that can be built and run here                 | Claiming Windows and macOS         | Other desktops are unbuilt and untested                           |
| First watch: three notes noticed when done, hidden for any existing save | §17.3 first playtest goal                                        | A scripted tutorial                | Schema 3 adds `guide`; older saves migrate to done                |
| Effects and warnings levels under the master                             | Alarms can stay while foley is turned down                       | All six buses with nothing on four | Music, ambience and dialogue buses wait for sound to put on them  |
| Small meshes cast no shadow; player-built pieces merge per colour        | 57% of draw calls were the shadow pass                           | Lower shadow resolution            | 590 to 450 calls at the start, 790 to 480 built out, same picture |
| Localization left undone                                                 | About 800 inline strings; a rushed extraction risks every screen | Partial extraction                 | Recorded as a release blocker in RELEASE.md                       |

### 2026-12-24: Milestone 7 choices

| Choice                                                                                                                         | Why                                       | Alternative rejected     | Consequence                                             |
| ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- | ------------------------ | ------------------------------------------------------- |
| A save is the whole world as JSON, minus floors and walls, which are rebuilt                                                   | §11: nothing a player notices may be lost | Field by field lists     | New state is saved without extra code                   |
| Envelope with schema 2, FNV-1a integrity, revision, one-transaction IndexedDB write keeping the previous copy, read-back check | §11 promises                              | localStorage blobs       | A cut write or full disk keeps the old save             |
| Loading rebuilds the game around the save                                                                                      | No renderer cache can be stale            | In-place swap            | A load takes a moment                                   |
| Autosave at dawn, arrivals, surfacing, rescues, finished projects, every five minutes of play and on leaving the tab           | Stable transitions                        | Save on close only       | Start-up carries on from the autosave                   |
| The only older save format is a synthetic version 1 fixture                                                                    | Nothing was released before M7            | Claiming real migrations | The path is proven on a fixture, not on a player's file |
| Deck grows only on the open levels, 3 cells a piece; spans reach 6 past support, frames further                                | Rooms are sealed hull                     | Free-form building       | Simple, readable support rule                           |
| Three difficulty levels change breach rate, squall odds, rescue cost and creature bites only                                   | §02 keeps stories and discoveries equal   | Scaling everything       | Harbor keeps your salvage on a rescue                   |
| Encounters are opt-in chambers off the lane; reaching the cache goes round them; none can be killed                            | §05 quiet route                           | Boss fights              | Outcomes set town talk                                  |

### 2026-12-24: Milestone 6 choices

| Choice                                                                                                 | Why                                        | Alternative rejected  | Consequence                             |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------ | --------------------- | --------------------------------------- |
| The crossing runs the rig a calendar minute per tick (about two real seconds) and stops for bad news   | §16 wants travel to advance the simulation | A loading screen      | The rig can flood while you shop        |
| No fare in either direction                                                                            | Nobody may be stranded by money            | A fare with credit    | Chits only buy goods                    |
| Last boat home 21:00; miss it and sleep in the public shed till 06:00                                  | §16 asks for a consequence                 | Night sailings        | A lost night, nothing else              |
| Buy at 125% of value, sell at 55%; counter goods carry their list price                                | §13 prices                                 | Free prices           | No recipe makes money from bought parts |
| Prices move 2% per unit of yesterday's trade, in season food is 10% cheaper, always within 80% to 125% | §16 bounded variation                      | Live repricing        | Quotes expire at noon and dawn          |
| Trust is 100 a heart; scenes at 2 and 5 hearts; eight hearts earns a line of thanks                    | §16                                        | Full eight heart arcs | The joint projects are not built yet    |
| Conversations live in saved state, not in the panel                                                    | §05 reload test                            | UI state              | A reload resumes mid scene              |

### 2026-12-24: Milestone 5 choices

| Choice                                                                                             | Why                                               | Alternative rejected     | Consequence                                                          |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------ | -------------------------------------------------------------------- |
| Fire, breaches, wear and sealed doors live in the station state with their own ledgers             | §06 wants every gain and loss accounted           | A separate effects layer | The audit stays exact through a fire or flood                        |
| Storms are planned the evening before, warned 90 minutes ahead and strike once                     | §05 asks for forecasts; §14 forbids hidden faults | Random strikes           | You can prepare, and the dive gate closes                            |
| A storm opens one seam or parts one cable                                                          | Recovery should be a clear job                    | Layered damage           | Peaceful play stays viable                                           |
| Nothing on standard play destroys cargo, takes the last tool or kills anyone                       | Brief's recoverability rule                       | Losses                   | A collapse means rescue and a day's rest; the loan pick never breaks |
| Every incident is logged as cause, warning, decision, recovery                                     | §05                                               | Event captions only      | The crew board lists the record                                      |
| Crew fight fire and bail on their own; patches and cable repairs wait for you                      | Parts stay your decision                          | Full auto-repair         | A seam keeps leaking until you act                                   |
| One animal, the warden crab: warns, lunges, sleeps at slack water, ignores a dark lamp, takes bait | §05 asks for an encounter with a quiet route      | Damage-based combat      | No attack button; named bosses wait for M7                           |
| The rival crew takes only what was never yours                                                     | §05 rival you can walk away from                  | Contested resources      | Declining costs nothing                                              |

### 2026-12-24: Milestone 4 choices

| Choice                                                                                                            | Why                                                                                         | Alternative rejected       | Consequence                                             |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | -------------------------- | ------------------------------------------------------- |
| Five residents, Bean and DOREEN are aboard from the first morning                                                 | §05 asks for them and there is no town to recruit from yet                                  | Arrivals over days         | The rig is lived in at once                             |
| All dialogue is new writing, about 200 short lines                                                                | The repository is public                                                                    | The brief's banks          | Far fewer lines than §15 plans                          |
| Jobs are offers scored from need, skill, deadline, travel and priority; the choice and what it beat are stored    | §08 asks for a visible reason                                                               | Fixed routines             | Every panel can say why                                 |
| Beds, seats, the range, bed cells, the tank, the dynamo and work orders are leased; leases expire after two hours | §08                                                                                         | Unclaimed targets          | A stranded or interrupted resident frees what they held |
| One climbing direction per ladder at a time, longest waiter first                                                 | §08                                                                                         | Passing through each other | Occasional waits                                        |
| Residents finish only work orders you queued, with parts from your pack, and only while you are aboard            | Parts should not leave your pack behind your back                                           | Auto repair                | Repairs still start with you                            |
| Grow beds sit on the weather deck under daylight, watered from the rain barrel                                    | The drinking cask drains through the pinhole leak, which would starve the beds by day three | Watering from the cask     | The leak matters for the basin, not for food            |
| A meal is wanted below 70 food, about two a day                                                                   | Three a day needs more than eight cells grow                                                | Fixed three meals          | Unattended food thins out after about nine days         |
| The brood tank stands in Works; its aerator is a one-cell pump                                                    | A large powered footprint would bridge gaps in the cable behind it                          | A 4 x 3 powered tank       | The tank is scenery around a small load                 |
| Habitation and Works windows open while someone is in the room                                                    | Six people breathing fell to 16% oxygen in two days                                         | Always open windows        | A sealed, empty station stays sealed for M2's tests     |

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
Crate 34, habitation switch 43 and lamp 44, locker 51 (Works), beacon switch 48. The west gate at
column 65 is the dive gate; the east gate at 87 stays locked for the town boat (M6). M3 added a kiln
on the weather deck (column 73), a precision table in habitation (35) and a tide wheel mount at the
landing's east end (81).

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

## The sea (authored in `src/content/sea.ts` and `src/sim/dive/layout.ts`)

| Field                   | Depth (m) | Band | Navigation challenge                                    |
| ----------------------- | --------- | ---- | ------------------------------------------------------- |
| B01 The Apron           | 0-40      | 1    | A gentle upward current                                 |
| B02 Bell Kelp           | 41-90     | 1    | Kelp snags moving cargo; pale roots mark the clear lane |
| B03 Rust Steps          | 91-140    | 1    | Hurrying raises silt; holding still clears it           |
| B04 The Sorting House   | 141-200   | 2    | A shutter on two circuits, and a narrow way over it     |
| B05 Blue Attic          | 201-255   | 2    | Cold builds; warm grilles and a lined suit answer it    |
| B06 The Kiln Yards      | 256-320   | 2    | Vents pulse on a count; rock shields                    |
| B07 Glass Arcade        | 321-385   | 2    | Glass dead ends; bolts mark real ways; a turning mirror |
| B08 Orchard Under Glass | 386-460   | 3    | Root screens, or the trellis round them                 |
| B09 Counterweight City  | 461-550   | 3    | Two lifts on different counts, each with a brake        |
| B10 The Unlit Exchange  | 551-660   | 3    | A quiet zone: no estimate, no sounding, only the line   |

Each field has a landmark, at least one shelter, six finds (one of each guaranteed near the way in),
four fish to note and four archive traces. Suits are rated to 150 m (band 1), 395 m (band 2) and the
floor (band 3); each grade is built from stock the grade below can reach.

Simulation: `src/sim/dive/layout.ts` (authored shape for a seed), `terrain.ts` (generation and
edits) and `dive.ts` (the diver). The rig keeps simulating while the diver is away.

## The crew (authored in `src/content/residents.ts`)

| Resident               | Shift | Sleeps      | Lunch | Own time           | Quiet habit       |
| ---------------------- | ----- | ----------- | ----- | ------------------ | ----------------- |
| Mara, maintenance      | 06-14 | 21:30-05:30 | 12:00 | 16:00 drawing      | sharpens a pencil |
| Ivo, salvage diver     | 07-15 | 22:00-06:00 | 12:00 | 17:00 rope work    | knots a cord      |
| Kit, cook and grower   | 05-13 | 20:30-04:30 | 12:30 | 15:00 tasting tray | peels a jar label |
| Sal, medic and watches | 11-19 | 23:00-07:00 | 12:00 | 09:00 buttons      | folds the rota    |
| Noor, radio            | 14-22 | 23:30-07:30 | 12:30 | 12:00 letters      | taps a rhythm     |

Supper is 18:00 to 19:30 for everyone. Needs (food, rest, company, comfort) run 0 to 100; mood is
their average plus what is on someone's mind. Bad air, standing water and a dark room draw a
remark, a reaction and a memory. Simulation: `src/sim/crew` (planner, step, kitchen, garden, tank,
routes); it touches the station only through work orders, device use and power draw.

## Trouble (authored in `src/content/hazards.ts`)

| Trouble      | Starts from                                     | Your options                                                   | Ends when                    |
| ------------ | ----------------------------------------------- | -------------------------------------------------------------- | ---------------------------- |
| Squall       | Planned at dusk for the next day, from day 3    | Stay out of the water, wait                                    | It passes, about three hours |
| Breach       | A storm opening a seam (Works, aft, Habitation) | Patch (Dry or Wet Patch), bail, open the aft door to the grate | Sealed and the floor dry     |
| Parted cable | A storm surge                                   | Mend with Braided Lead                                         | The segment is whole         |
| Fire         | Sparks from a surge                             | Beat it out, wedge the door to smother it                      | Out, burnt or smothered      |
| Wear         | Running machines                                | Service with cloth (to 60%) or grease (to full)                | Above 30%                    |
| Collapse     | Six minutes somewhere dangerous                 | Help them up, or a crewmate will                               | Rested                       |
| Rival        | Some mornings from day 4                        | Meet their diver, or ignore them                               | They cast off                |

Sealed doors and fire cut walking routes; a fire near a ladder closes it. Residents flee, muster on
your call and reroute when a way closes. A rescue from below grants two quiet hours.

## Port Remnant (authored in `src/content/town.ts`)

Three levels: the seed roof, the quiet mezzanine and the platforms. Boat at the left, stalls and
boards under the train shed, the flooded end and observation deck at the right. Nine people keep
their own hours; the map (M ashore, or the sign) says where each one is or will be.

| Season (14 days) | Festival               | Bring         | Market days |
| ---------------- | ---------------------- | ------------- | ----------- |
| Thaw             | Day 11, Open Windows   | A seed packet | 3 and 10    |
| Glare            | Day 12, Long Table     | Food          | 3 and 10    |
| Drift            | Day 9, Return Mail     | Nothing       | 3 and 10    |
| Frost            | Day 13, One Lit Window | Nothing       | 3 and 10    |

Each festival joined adds a coloured light to the gold row on the horizon, seen from the rig.

## Long game (authored in `src/content/projects.ts`, `expansion.ts`, `src/sim/dive/boss.ts`)

| Ambition               | Proof before materials               | When done                                           |
| ---------------------- | ------------------------------------ | --------------------------------------------------- |
| Public refuge          | Favours done ashore                  | Awning and guest bunks; a guest and 3 chits a night |
| Survey observatory     | Four species, then three fields      | Brass dome; squalls seen a day sooner               |
| Floating neighbourhood | A festival, then six hearts of trust | Rafts alongside; a seed market at the landing       |

Projects can be declined and taken up later, or closed and reopened without loss. Five measures
(quiet days, verified depth, things known, favours and hearts, guest nights) each earn one keepsake
once; they are never summed.

| Encounter     | Where              | Ways through                                                                   |
| ------------- | ------------------ | ------------------------------------------------------------------------------ |
| Ash Porter    | The Kiln Yards     | Turn its shell while it cools, wait dark and distant, or go round to its cache |
| Bellwether    | Counterweight City | Set both delivery flags, throw the outer switch, or go round                   |
| Long Receiver | The Unlit Exchange | Three pulses from cover, then answer, record or leave; or go round             |

## Saves

Slots: an autosave and three manual. Each keeps the previous copy. Export is the envelope as a
file; import needs an empty slot and a clean open. A newer schema is refused and left untouched.

## Movement and input rules

Walk 92, climb 64, ground accel 780, braking 950, gravity 680, terminal 230, hop 140 px/s. Hitbox
10 × 23. Under water: swim 80 px/s (suits vary), accel 420, drag 300, hitbox 12 x 14. Coyote and buffer 6 ticks. The hop peaks about 13 px: cosmetic by design, never enough to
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
| Dive planner, chart            | Paused                                                 |
| Crew, resident, beds, tank     | Paused                                                 |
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

## Milestone 3 gate

| Requirement (§05)                                                                                               | State                                                                 |
| --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Open landing, tether, loan gear, pressure bands, dive meter                                                     | Done                                                                  |
| Current previews                                                                                                | Currents are drawn as moving streaks; the planner names known hazards |
| Digging, terrain mutation, salvage hauling, emergency return                                                    | Done                                                                  |
| Discovery map kept for the session                                                                              | Done (chart)                                                          |
| First three fields end to end, then all ten                                                                     | Done                                                                  |
| Resource tables, gateways, shelters, a noncombat challenge per field                                            | Done                                                                  |
| Several seeds, boundary tunnel, negative chunk indices, full pack, interrupted generation, rescue with no cargo | Tests                                                                 |
| Return to a changed cave, recover a marked bundle, surface with something that changes a rig decision           | Tests: bundle recovery; sea iron fired in the kiln; tide wheel        |
| Pressure warning readable without sound                                                                         | Text and caption                                                      |
| No hostile pursuit or bosses                                                                                    | None                                                                  |

## Milestone 8 gate

| Requirement (§05, §17)                     | State                                                                                       |
| ------------------------------------------ | ------------------------------------------------------------------------------------------- |
| Replace provisional assets                 | **Not done**: assets remain code-made and provisional                                       |
| Lighting, water                            | As built in M1 to M7; no further art pass                                                   |
| Audio                                      | Effects and warnings levels, alarm and horn cues with captions; still placeholder, no music |
| Accessibility, onboarding                  | Muted and reduced motion browser test; first watch notes                                    |
| Localization readiness                     | **Not done**                                                                                |
| Content audits                             | `content:check` counts the ledger, checks integrity and money loops                         |
| Performance                                | Four captures; draw calls reduced; **frame rate unmeasured**                                |
| Economy                                    | No buy, sell or craft loop makes money (test)                                               |
| Web output                                 | 528 kB app, 598 kB Three.js, nested path test, identical rebuilds                           |
| Desktop packaging                          | Linux `.deb`, unsigned; offline, save, export, reinstall and load checked                   |
| Clean install, upgrade, recovery           | M7 to M8 upgrade, frozen saves, backup recovery, clean clone                                |
| First hour and dense late save by a person | **Not done**; a generated late save was benchmarked                                         |
| Counts, known issues, recommendation       | [RELEASE.md](RELEASE.md): not ready for public release                                      |

## Milestone 7 gate

| Requirement (§05)                                                               | State                                                                                                                  |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Structural expansion, module relocation                                         | Deck spans and frames; moving bank, dynamo and fans                                                                    |
| Enduring projects, opt-in bosses, milestone rewards                             | Done                                                                                                                   |
| Salvage alternatives                                                            | Rewards are keepsakes; parts also come from crab, rival, town and rafts                                                |
| Complete settings, rebindable actions                                           | Text, motion, captions, sound and volume, contrast, colour preview, dead zone, left hand, difficulty, keys and buttons |
| Named save slots, migration, recovery, export                                   | Done                                                                                                                   |
| Invalid placement, wet room moved under load                                    | Tests                                                                                                                  |
| Interrupted saves, no space, future schema, stale slot, rejected import         | Tests                                                                                                                  |
| Settings reset without world loss                                               | Browser test                                                                                                           |
| Finish one project, refuse another, beat or bypass an encounter, another season | Tests                                                                                                                  |
| Name and keepsakes survive save, export, import and rescue                      | Tests                                                                                                                  |

## Milestone 6 gate

| Requirement (§05)                                                                    | State                       |
| ------------------------------------------------------------------------------------ | --------------------------- |
| Travel planning, standby watch, arrival, return                                      | Done                        |
| Nine townspeople, shops, ledger, requests                                            | Done; five requests         |
| Friendship scenes                                                                    | Two each, at 2 and 5 hearts |
| Four seasons, a festival each, one clock                                             | Done                        |
| Planner shows time away, weather, on duty, space, missed departure                   | Done                        |
| Price variation after exact transaction tests                                        | Done                        |
| Midnight at sea, full pack, missed market day, delivery at closing, reload mid scene | Tests                       |
| Rig active offscreen; home without a fare; services discoverable                     | Tests                       |
| A Port Remnant consequence visible from the rig                                      | Festival lights             |

## Milestone 5 gate

| Requirement (§05)                                                                     | State                                                                         |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Forecast storms, leaks, fires, damage, wear                                           | Done                                                                          |
| Wildlife and combat with a quiet route                                                | One animal; no weapons                                                        |
| Evacuation and rescue                                                                 | Muster, flight, collapse and rescue                                           |
| Rival activity                                                                        | A visiting crew                                                               |
| A director that respects the simulation                                               | Storms and visits only, never while something else is wrong or after a rescue |
| Cause, warning, decision, recovery log                                                | Done                                                                          |
| Power loss with flooding, interrupted rescue, cut evacuation route, long low pressure | Tests                                                                         |
| Rival, animal, lost tool, restored service, reopened compartment                      | Tests                                                                         |

## Milestone 4 gate

| Requirement (§05)                                                                              | State                                 |
| ---------------------------------------------------------------------------------------------- | ------------------------------------- |
| Five residents, Bean, DOREEN                                                                   | Done                                  |
| Schedules, needs, job offers, reservations, pathfinding, rest, bounded memory, routines        | Done                                  |
| Hydroponic beds, galley, brood tank, meal service                                              | Done (one public tank)                |
| Content banks                                                                                  | Original lines only, far short of §15 |
| A quiet action and a visible reaction to bad rooms for each                                    | Done                                  |
| Replay a week with different priorities                                                        | Tests                                 |
| Block the primary ladder, reassign a cook mid preparation, dry bed, full tank, protected break | Tests                                 |
| Stranded leases released, one bed each, chat never starves a critical job                      | Tests                                 |
| A meal with no player intervention; reasons in an inspector                                    | Tests and browser test                |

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
