# The evaluation drive and the Moroccan code de la route

This table compares the examiner in the evaluation drive with the **Décret n° 2-10-420 du 29 septembre 2010** on the rules of road traffic.
The decree applies **Loi n° 52-05 portant code de la route** (BO n° 5878 bis, 30/09/2010) and took effect on 1 October 2010.

The text used is the transcription published by maroctl.com. It has not been checked against the Bulletin officiel, so **check the official text before relying on any detail**.

Every remark the examiner makes shows its article ("📖 Décret 2-10-420, art. …"). The mapping is in `Simulation/Simulation.Law.cs`.

## What "1:1" can and cannot mean

- **The decree sets rules, not a test grid.**
  - The points (−3 minor, −10 serious, −25 eliminatory), the pass mark of 70 and each remark's severity are exam practice. They are not law.
  - Remarks marked *test practice* are ones an examiner makes although the decree gives no figure for them. Examples: the two-second gap, rolling back, weaving.
- **Some numbers are not in the decree.** In those cases the simulation uses a reasoned threshold and says so in the remark:
  - stopping distance for amber: 1 s reaction plus 4 m/s² braking;
  - "too slow" off the motorway: half the limit;
  - what counts as "at the kerb".
- **Some rules cannot be checked because the simulation does not have the situation.** These are listed as *Not simulated*.

Status key:
- ✅ checked
- ◐ partly checked (some cases or an approximation)
- ✗ not simulated
- — not about a car driver

## Title I – II: general rules (art. 1 – 94)

| Art. | Rule (summary) | Status | Examiner remark(s) / reason |
|---|---|---|---|
| 1 | Definitions | — | |
| 2 | Do not create a danger or hindrance | ✅ | collisions, `rollback`, `harsh-brake` (general) |
| 3 | Keep close to the right edge | ✅ | `wrong-side`, `centre`, `weaving` |
| 4 | Screens in view of the driver | ✗ | no in-car devices |
| 5 | Do not enter a junction you will block; manoeuvre and reverse only when safe | ✅ | `box`, `box-block`, `moving-off`, `reverse-road` |
| 6 | No crossing continuous lines; lanes and arrows | ✅ | `line`, `straddle`, `turn-lane`, `keep-right` (right-hand lane unless overtaking or turning left) |
| 7 | Seat belts | ✅ | `seatbelt` (driver; there are no passengers) |
| 8 | Children under 10 not in front | ✗ | no passengers |
| 9 | No hand-held phone | ◐ | a question of the guided drive ("The phone rings"); no phone in the car |
| 10 | Safe following distance (70 m / 100 m figures are for convoys) | ◐ | `tailgating` (under 1 s anywhere; under 2 s at speed, under 3 s on a wet road or in poor visibility — rules of thumb), `queue-gap`. Convoys not simulated |
| 11 | Adapt speed to conditions | ✅ | `weather-speed` (you must be able to stop within what you can see in rain, fog or sand), `wet-speed` (standing water, no figure in the decree), `corner-speed`, `skid`, `bend-speed`, `approach-speed` |
| 12 | Slow near bends, crests, schools, poor visibility… | ✅ | `bend-speed`, `school`, `animals`, `stopped-vehicle`, `weather-speed`, `crest-speed` (over 75 km/h towards a blind crest on a two-way country road), `rail-approach` (over 55 km/h within 50 m of a level crossing) |
| 13 | 30 km/h passing a group of pedestrians | ✅ | `pedestrian-near`; `pedestrian-group`: three or more walking together on the road or the verge, passed above 35 km/h (a group walking along a country verge is staged) |
| 14 | No racing | ✗ | |
| 15 | 60 km/h in town (80 where designated) | ✅ | `speeding` against the signs of each street |
| 16 | Probationary licence: 90 km/h | ✅ | option *Probationary licence* → `speeding` |
| 17 | 100 km/h out of town (motorcycles, ≤ 3.5 t); 90 km/h for goods vehicles of 3.5–12 t and public transport of 3.5–10 t | ✅ | `speeding`, by the vehicle chosen (the truck and the minibus are in the 90 km/h classes; heavier classes are not offered) |
| 18 | Motorway 120 km/h (100 km/h for goods vehicles of 3.5–12 t and public transport over 3.5 t); minimum 60 km/h in normal traffic | ✅ | `speeding`, `too-slow` (under 60 km/h) |
| 19 – 22 | Mopeds, machines, wide vehicles, speed stickers | — | the learner drives none of these; speed stickers are not drawn |
| 23 | No abnormal slowness; hazard lights; 30 km/h on unpaved roads and residential zones | ◐ | `too-slow`, `hesitation`, `no-hazard` (stranded without hazard lights, K), `hazard-moving` (driving on with them); no unpaved roads |
| 24 | Pass oncoming on the right, overtake on the left | ✅ | `wrong-side`, `undertake` |
| 25 | Move right when passing oncoming traffic | ✅ | `oncoming`, `narrow` |
| 26 | Mountain roads: the descending driver stops first | ◐ | narrow sections use priority signs (art. 77) instead |
| 27 | Overtake only when safe; never less than 1 m from two-wheelers, pedestrians, riders, animals, carts | ✅ | `overtake`, `oncoming`, `close-pass`, `animal-near` |
| 28 | Passing on the right if the vehicle ahead turns left | ◐ | `undertake` is only judged on the motorway, where nobody turns left; in town, passing a car that waits to turn left is not faulted |
| 29 | No overtaking without forward visibility | ◐ | `line` (continuous lines mark the blind places); visibility itself not computed |
| 30 | Leftmost lane of a 3+-lane two-way road | ✗ | no such roads |
| 31 | Return to the right without inconvenience | ✅ | `cut-in` |
| 32 | When overtaken: move right, do not accelerate | ✅ | `being-overtaken` |
| 33 | Wide or long vehicles pull over on narrow roads | ✅ | driving the truck or the minibus: `wide-vehicle` (not kept right or slowed for oncoming traffic on a narrow road), `wide-let-pass` (a queue held up for 40 s without pulling right) |
| 34 | Approach junctions with care | ✅ | `approach-speed`, `observation` |
| 35 | Turning right / left: position; give way to oncoming | ✅ | `cut-corner`, `turn-lane`, `left-turn` |
| 36 | Priority to the right | ✅ | `priority-right` |
| 37 | Roundabouts: signal lane changes | ✅ | `signal` (exit signal) |
| 38 | STOP: stop at the line, give way | ✅ | `stop`, `stop-position` |
| 39 | Give way to emergency and authority vehicles | ✅ | `emergency` |
| 40 | Reserved lanes and cycle tracks at junctions | ◐ | `bus-lane`, `cycle-lane`: allowed within 30 m of a junction, while signalling right or pulling in; `cyclist`: turning right across a cyclist (or a rider by the kerb) going straight on beside or behind you; cyclists ride in the cycle lanes, and one is staged coming up as you turn right |
| 41 | Obey light signals | ✅ | see art. 69 |
| 42 | Signal before turning, slowing or rejoining traffic | ✅ | `signal`, `signal-late`, `signal-wrong`, `signal-left-on`, `lane-signal`, `overtake-signal`, `rejoin-signal` |
| 43 | Horn: in town only for imminent danger; outside only to warn; no long blasts | ✅ | `horn-town`, `horn-long`, `horn` |
| 44 | At night: lights instead of the horn | ✅ | `horn-town` at night; headlight flash (Y): `flash` when it warns someone ahead at night or out of town, `flash-held` when held on oncoming traffic |
| 45 | Park on the shoulder where possible | ◐ | `park-kerb` (parking task) |
| 46 | Forbidden stopping: pavement, left side, double parking… | ✅ | `sidewalk`, `park-left`, `stop-lane` |
| 47 | Dangerous stopping places | ✅ | `park-junction`, `crosswalk-stop`, `stop-danger` (near a bend out of town, on a crest, on a bridge, in a tunnel, by a level crossing) |
| 48 | Park ≥ 5 m / 12 m from junctions | ✅ | `park-junction` |
| 49 | Doors | ✗ | the learner never gets out |
| 50 – 51 | Lights when visibility is poor; main beam | ◐ | `no-lights`, `lights` at night, in rain, fog and sand wind; main beam (T): `dazzle` with someone coming within 160 m or followed within 60 m, `dip` when you switch in time; fog lamps (U): `fog-lamps` when on with visibility over 150 m, `fog-lamps-on` in thick fog |
| 52 – 54 | Lights of stopped vehicles, breakdowns | ✅ | `no-hazard`, `hazard`; warning triangle (I): `triangle`, `no-triangle` (none within 45 s), `triangle-left`; `breakdown-lane`, `breakdown-place`, `breakdown-pulled-over` |
| 55 – 59, 63 – 66 | How signs are installed | — | |
| 60 – 62 | Traffic officers' signals | ◐ | guided drive only: an officer with his arm up on a green light (`guided-officer`), side-on with his arms out on a red light, a gendarme waving the car over (`guided-police`, `guided-police-lane`, `guided-police-signal`) |
| 67 – 74 | Traffic lights | ✅ | `red-light`, `amber-light` (amber when you could have stopped), `stop-line`, `box`; no arrows or flashing lights |
| 75 – 79 | Signs: danger, priority, roundabouts, prescriptions | ✅ | `bend-speed`, `yield`, `stop`, `roundabout-yield`, `one-way`, `speeding`, `school` |
| 80 – 83 | Direction signs | — | |
| 84 – 86 | Road markings | ✅ | `line`, `straddle`, `stop-line` |
| 87 | Zebra crossings: give way, no stopping on them | ✅ | `pedestrian`, `crosswalk-stop` |
| 88 | Bus lanes | ◐ | `bus-lane`: some boulevards have a bus lane outside the general lane (solid line, BUS painted, broken over the last 20 m); the buses in the traffic keep to the general lane |
| 89 – 92 | Markers, posts, roadworks signs | ◐ | road works: cones, temporary signs and a works speed limit (30 in town, 50 elsewhere): `works-speed`, `works`; some works have a flagman with STOP / GO signals instead of priority signs: `flagman` (eliminatory if you pass on STOP); no markers or posts |
| 93 | Do not cut into processions | ✗ | |
| 94 | After an accident | ◐ | the learner's own crash ends the drive; the guided drive stages someone else's accident (`guided-accident`, `guided-accident-close`) |

## Title III: special rules (art. 95 – 146)

| Art. | Rule | Status | Remark / reason |
|---|---|---|---|
| 95 | Use only the lanes meant for you | ✅ | `sidewalk`, `emergency-lane` |
| 96 – 99 | Weather bans, tunnels, exceptional loads | ◐ | tunnels: `tunnel-lights` (no dipped headlights), `tunnel-overtake`, `tunnel-stop`; no authority closes roads for the weather; no exceptional loads |
| 100 – 109 | Level crossings and trams | ◐ | on ordinary drives, level crossings with lights and half-barriers on some country roads (with a warning sign before them) and trams down the middle of some boulevards in big cities: `rail-flashing`, `rail-stopped`, `rail-tram`, `rail-tram-brake`, `collision-rail`, and `rail-wait`, `rail-tram-wait` when you wait. Trams always have priority and ignore the lights (no tram signals). The guided drive stages its own (`guided-rail`, `guided-tram`) |
| 110 | Helmet on a motorcycle | ✅ | `helmet` (when the learner rides the motorcycle) |
| 111 – 115 | Two-wheelers, animal-drawn vehicles (other rules for them) | — | not checked for the learner's motorcycle; others share the road with you |
| 112 | Cycle lanes | ✅ | `cycle-lane`: half the one-way streets have one along the right-hand kerb, and cyclists ride in them; `close-pass` counts them as vulnerable road users |
| 116 – 125 | Pedestrians' own rules | — | pedestrians (including jaywalkers) are AI |
| 126 | Slow down for zebra crossings; pedestrians crossing have priority | ✅ | `zebra-approach`, `pedestrian`, `hit-ped-*` |
| 127 | No overtaking near pedestrian crossings | ✅ | `overtake-crossing` |
| 128 | Slow down near a stopped vehicle | ✅ | `stopped-vehicle`, `pedestrian-near` |
| 129 | Car parks: very low speed | ✅ | `lot-speed` |
| 130 – 136 | Herds and their drivers | ◐ | `animals` (slow down for animals on the road) |
| 137 – 146 | Sporting events | — | |

## Title IV: motorways (art. 147 – 157)

| Art. | Rule | Status | Remark / reason |
|---|---|---|---|
| 148 | Enter and leave only by slip roads | ✅ | the network only connects by slip roads |
| 149 – 151 | Who may use the motorway; no lessons | — | |
| 152 | No central reservation, U-turns, reversing, hard shoulder or stopping | ✅ | `motorway-uturn`, `reverse-road`, `emergency-lane`, `motorway-stop` |
| 153 | After a forced stop: get off the carriageway, warn others | ✅ | a breakdown is staged (once, late, on a free drive; in the Breaking down drill): the engine cuts out, then the learner is judged on the hazard lights, getting out of the traffic, the triangle, and rejoining after the repair |
| 154 | Merge at the traffic's speed, give way at the start of the lane; move right before the exit | ✅ | `merge-speed`, `merge-yield`, `exit-lane` |
| 155 | Blind spots when changing lanes | ✅ | `blind-spot` (driver's seat view) |
| 156 | Heavy vehicles' lanes | — | applies to motorways with three or more lanes; these have two each way |
| 157 | No cutting back after each overtake; no sudden cut-ins | ✅ | `cut-in` |

## Remarks that are exam practice

These are not rules of the decree. They are what an examiner looks for.

| Remark | Why |
|---|---|
| `observation`, `moving-off`, `blind-spot` | Head checks are how the examiner checks the "ensure it is safe" of art. 5, 27, 34, 42 and 155 |
| `hesitation`, `queue-gap`, `rollback`, `weaving`, `stop-position`, `harsh-brake` | Driving-test criteria; the decree has only the general rule (art. 2, 10, 23) |
| `tailgating` at two seconds | Art. 10 gives no figure; two seconds is the rule of thumb |
| Parking-task grading (`park-*` angle, lines, moves) | Test manoeuvre |

Source: [Décret n° 2-10-420 (maroctl.com)](https://maroctl.com/routier/code-de-la-route/decret-n-2-10-420-regles-de-la-circulation-routiere/). This is a learning aid, not legal advice.
