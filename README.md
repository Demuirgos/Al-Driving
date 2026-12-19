# ElDriving — Moroccan Highway Code trainer

A Blazor WebAssembly app with **no server side**: lessons, quizzes, a mock theory exam, **practice drills**
(short drives that each teach one skill) and a **live driving evaluation** in a procedurally generated city. Everything runs in the browser,
and progress is saved in `localStorage`.

## Run

```bash
dotnet run --launch-profile http     # http://localhost:5146
dotnet test tests/ElDriving.Tests     # the simulation and examiner tests
```

The test project compiles the simulation sources directly (no browser). It checks that the examiner marks scripted
bad drives with the right faults (no belt, no mirror check, slow reaction to a pedestrian, a repeated fault), that the
verdict follows the scoring rules, that an emergency stop on command is judged, and that the replay recording parses. It also
checks that a shared drive file reads back as it was written and refuses damaged ones, and the vehicle checks' cockpit-drill rules.

## Deploy

### GitHub Pages

`.github/workflows/deploy.yml` publishes the app on every push to `main` (or by hand from the Actions tab).
Turn it on once: **Settings → Pages → Build and deployment → Source: GitHub Actions**. The site then lives at
`https://<user>.github.io/<repo>/`.

The workflow sets `<base href>` to the repository's sub-path (or `/` for a custom domain or a `<user>.github.io`
repository), copies `index.html` to `404.html` so deep links such as `/lessons/3` open the app, and adds `.nojekyll`
so the `_framework` folder is served. Nothing needs changing in the source.

### Cloudflare Pages

Create a Pages project from this repository and use:

| Setting | Value |
|---|---|
| Production branch | `main` |
| Build command | `./build.sh` |
| Build output directory | `output/wwwroot` |

`build.sh` installs the .NET 10 SDK and publishes the static WebAssembly app. No server runtime, environment
variables, API tokens, or secrets are needed. Cloudflare Pages serves the app at the site root and automatically
routes client-side paths to `index.html`; do not add a `404.html` file to the output, because Pages uses its absence
to enable SPA fallback. The `wwwroot/_headers` file prevents the app from being embedded in third-party pages.

### Any other static host

```bash
dotnet publish -c Release -o publish
```

Upload `publish/wwwroot` to any static host (GitHub Pages, Netlify, Azure Static Web Apps, S3…).
Configure the host to serve `index.html` for unknown paths (SPA fallback). If the app is hosted
under a sub-path, change `<base href="/">` in `wwwroot/index.html`.
The service worker caches the published app shell and Blazor assets for offline study; its cache
version is derived from the generated asset manifest.

## What's inside

| Area | Where |
|---|---|
| Lessons (13 for category B, 5 more for motorcycles, trucks and buses), sign catalogue (112 signs: danger, priority, prohibition, obligation, information, direction signs, panels, road markings, temporary signs), question bank | `Data/`, `Data/Signs.More.cs`, `Data/Lessons.Licences.cs` |
| Question bank: 409 written questions in English, French and Arabic (one file per group, checked by `node tools/check-content.mjs`), 24 of them on a 3D picture of a situation, plus one question per sign generated from the catalogue. `questions-exam.txt` follows the real paper: several right answers to tick ("1 and 3"), paired yes/no options in a fixed order, and NARSA's themes (the driver, the vehicle, papers and sanctions) | `Data/Content/questions-*.txt`, `Data/Questions.cs`, `wwwroot/js/scenes/quiz.js` |
| Translations (French, Arabic) of the interface, the lessons, the questions and the simulator's messages | `Services/Localization*.cs`, `Data/Content/`, `Data/ContentText.cs` |
| Licence choice (B, A1/A, C or D): the theory track and the mock exam follow it | `Components/LicencePicker.razor`, `Data/ExamRules.cs` |
| Progress backup: download it as a file, restore it, or erase everything | `Components/BackupSettings.razor`, `wwwroot/js/files.js`, `Services/ProgressService.cs` |
| Sign artwork (SVG, shared by lessons and the map) | `Data/SignSvg.cs` |
| Progress (localStorage) | `Services/ProgressService.cs` |
| First-use guide (dismissal saved locally) | `Components/FirstUseGuide.razor` |
| Saved lessons, signs, quiz questions, and lesson notes | `Pages/SavedPage.razor`, `Services/ProgressService.cs` |
| Accessibility settings (text size, contrast, reduced motion) | `Pages/SettingsPage.razor`, `wwwroot/js/accessibility.js` |
| Missed-question review, spaced out: a missed question comes back after 1, 3, 7 and 14 days and leaves the list only after it has been answered right at each step | `Pages/ReviewPage.razor`, `Components/QuizRunner.razor`, `Services/ProgressService.cs` |
| Adaptive quiz practice | `Pages/AdaptivePracticePage.razor`, `Services/ProgressService.cs` |
| Readiness checklist, topic accuracy, and attempt history | `Pages/ProgressPage.razor`, `Services/ProgressService.cs` |
| Live-drive quick-start guide and personalized debrief recommendation | `Components/DriveTutorial.razor`, `Pages/DrivePage.razor` |
| Vehicle checks (`/checks`): the cockpit drill in the right order, dashboard warning lights, tyres, and the levels under the bonnet, with a reason after each answer and stars kept with the drills | `Data/VehicleChecks.cs`, `Pages/ChecksPage.razor`, `Components/CheckPicture.razor`, `Services/LocalizationChecks.cs` |
| Share a drive: the debrief of a drive or a drill saves a `.eldrive` file (gzip of a JSON header with the examiner's remarks, then the replay recording; a finished drill also carries its ghost) to download or send from the phone's share sheet. `/replay` opens one on this device only, shows the replay and the remarks in the viewer's language, and can start the drill against the shared ghost | `Services/DriveShare.cs`, `Pages/ReplayPage.razor`, `Components/ReplayPanel.razor`, `wwwroot/js/files.js`, `Services/GhostStore.cs` |
| Contextual content-correction links for lessons and quiz questions | `Components/ContentFeedback.razor`, `Pages/LessonPage.razor`, `Components/QuizRunner.razor` |
| Phone layout: card lists (lessons, lesson sections, signs, drills, steps, saved items) become swipe decks; wide lesson pages keep one large scene beside the text that follows the section being read | `Components/Deck.razor`, `wwwroot/js/deck.js`, `wwwroot/js/lesson.js`, `wwwroot/css/deck.css` |
| 3D lesson scenes: an animated diorama for every lesson section and road sign, with play, seek, views and drag to turn; a picture of each for pages, cards and the exam | `Data/Scenes.cs`, `Components/LessonScene.razor`, `Components/LessonIllustration.razor`, `wwwroot/js/scenes/`, `wwwroot/css/scenes.css` |
| Installable PWA with an offline app shell and cached study/driving assets | `wwwroot/manifest.webmanifest`, `wwwroot/service-worker.js`, `wwwroot/index.html` |
| Pages: home, lessons, quiz, mock exam (40 questions, 32 to pass for B; 46 questions, 38 to pass for the other licences; balanced across topics; one or several answers per question, as at the exam centre; an answer can be changed until it is confirmed), signs, practice drills, live drive (which also runs the drills: `drive?drill=ID`) | `Pages/` |
| Practice drills: the catalogue, and drill mode in the simulation (route, staged situations, end, stars) | `Simulation/Simulation.Drills.cs` |
| Guided drive (`/guided`): the exam situations, the autopilot that drives into them, the staging, the page | `Simulation/Situations.cs`, `Simulation/Simulation.Pilot.cs`, `Simulation/Simulation.Stages.cs`, `Simulation/Simulation.Guided.cs`, `Pages/GuidedPage.razor`, `Services/LocalizationGuided.cs` |
| Driving simulation, AI traffic, examiner, scenario director | `Simulation/` (namespace `ElDriving.Sim`) |
| 3D renderer (three.js, WebGL 2): main loop, camera, cockpit, input (keyboard, touch, gamepad) | `wwwroot/js/drive.js` |
| Renderer modules: streamed world data (shared with the 2D renderer), region streamer, shared helpers, vehicle and pedestrian models, moving actors, buildings (facade texture atlas), town streets (markings, kerbs, boulevards, parks, signs, lights, street lamps), parked cars and reflections, terrain tiles and country roads, bridges, viaducts, tunnels and rivers, sound, sky through the day, crash damage and headlights, car parks and the parking target | `wwwroot/js/drive/` (`worlddata`, `stream`, `core`, `models`, `actors`, `buildings`, `streets`, `world`, `terrain`, `structures`, `audio`, `daylight`, `damage`, `parking`) |
| 2D fallback renderer, used when WebGL 2 is unavailable | `wwwroot/js/drive2d.js` |
| Phone and tablet controls (both renderers): steering wheel, tilt or arrow buttons (remembered per device), analog pedals, the page's switches, and the "turn your phone" card that goes full screen in landscape where the browser allows it | `Components/TouchControls.razor`, `wwwroot/js/drive/touch.js` |
| three.js r187, vendored (MIT, see its `LICENSE`) | `wwwroot/lib/three/` |

### 3D lesson scenes

Every lesson section and every road sign has a small animated diorama (`wwwroot/js/scenes/`, built on three.js and the
vehicle and pedestrian models of the live drive). `stage.js` is the kit (roads, blocks, signs, lights, cars and people
moving along paths, and the teaching layer of arrows, zones, gaze sectors and labels); `lessons-a/b/c.js` and
`signs.js` hold the scenes, and `Data/Scenes.cs` maps lesson sections and signs to them.

* A page shows each scene's **picture** at once (`wwwroot/img/scenes/{id}.webp`). Only the scene most in view runs
  live, on one shared WebGL canvas. Without WebGL, or with reduced motion (which leaves it paused), the picture is enough.
* Covers (`cover-{lesson}.webp`) are drawn without labels, ticks, arrows or zones. Lesson cards, lesson headers and the exam use
  them, so that a picture never gives an answer away.
* The learner drives the vehicle of the **licence category** studied for: the white learner car (B), the red learner
  motorcycle (A), the learner truck (C) or the learner minibus (D), its front where the car's would be. A scene about a car
  (speed limits, mirrors, parking, "no trucks", the bus lane) says `carOnly: true` and keeps it. Categories A, C and D
  have their own pictures in `wwwroot/img/scenes/{a,c,d}/` wherever the vehicle changes; the render tool lists those
  scenes in `Data/Scenes.Learner.cs`.
* After changing a scene, render the pictures again with the app running:

  ```
  dotnet run --launch-profile http
  node tools/render-illustrations.mjs            # all of them, or name ids or prefixes: parking- sign-no-entry
  ```

  It drives a headless Chrome or Edge (Node 22+, no packages) and writes 800×450 pictures and 640×360 covers.

### Guided drive

`/guided` (linked from the practice page) puts the code-exam questions on the road. The car drives itself (an
autopilot that steers the learner's own car through the normal physics) into one of the situations in
`Situations.All`: priority to the right, STOP, amber lights, a blocked junction, pedestrians, a child, a herd, an
obstacle, an ambulance, overtaking, an accident, rain, fog, a sharp bend, a narrow mountain road, the motorway, a
police officer directing the traffic, a level crossing, a tram, parking, a police checkpoint… Just before the
decision the world freezes and a yellow arrow points at the road user the question is about. The learner either
picks one of three answers, which the autopilot then carries out, right or wrong, or takes the wheel after a
three-second countdown and drives it. The examiner judges the driving with the usual rules plus the situation's
own points (hesitating when the way was yours, speeding up towards a danger, too fast for the conditions). Like an
instructor, it brakes for the learner just before an impact. The verdict explains the right answer and any
faults, and can replay the situation the right way. A round keeps the same city: each scene is staged near the
last one, and the renderer cuts to it (`cut()` in `drive.js` and `drive2d.js`).

In each situation, answer 0 is the right one (the page shuffles the order shown). `Focus` lists the examiner's
remark codes that mean the point was missed. Questions of law (papers, alcohol, penalties, the phone) can only be
answered (`ChoiceOnly`). For parallel parking the autopilot does the manoeuvres itself (`PilotPlan.Manoeuvre`: the
créneau in two arcs, or the wrong ways), and driving it is judged as the exam judges a créneau. The level crossing and the tram run on `Track` (`Simulation.Rail.cs`), drawn
by `wwwroot/js/drive/rail.js`; police officers are pedestrians whose outfit (7–13) is what
they are doing (`POSE` in `people.js`, animated by `officerGesture` in `gait.js`). The staging of the
later scenes is in `Simulation.Scenes.cs`.

### The trip

`/trip` (linked from the practice page) puts every situation of `Situations.All` on one road trip, watched from above
in a near-isometric diorama view (`view: 'iso'` in `drive.js`: a long lens far away; ⟲ ⟳ or [ ] turn it, − + zoom, C
still goes to the chase view and the seat). The view can be dragged over the map (right-drag or Shift-drag turns it, the
wheel or two fingers zoom, a double click, ⌖ or Home goes back over the car); on the road it drifts back by itself a few
seconds after the last drag, and every new question brings it back. It has the look of the lesson scenes
(`drive/diorama.js`): towns are built in the warm limewashes and at most four storeys high, the followed car has a mint
ring, the edges fade into dark teal, and whatever stands between the camera and the car (or the road user a question is
about) is cut away above knee height, so a house never hides the car. The car leaves Dar Lbida, takes the motorway, crosses the countryside and the
mountain pass and comes back into town (`Trip.Legs` in `Simulation/Trip.cs`; the town situations can only be staged in
the big city). Between two situations an autopilot cruise (`DriveConfig.Cruise`, `Simulation.Trip.cs`) drives to where
the next one is staged, which waits, frozen, until the car gets there; after about two minutes (`TripJourney.CruiseCap`)
the trip jumps ahead to it. At the question the world stops; a right answer is carried out and the trip goes on. A
wrong one is played out with the situation's road users blind to the learner (`TripMistake`) and no instructor braking
for other vehicles, so it ends as it would on the road; then time goes back (`TripJourney.Rewind` stages the
situation again and runs it straight to the question) and the tried answer is struck out until the right one is picked.
The place reached is saved (`ProgressData.TripDone`), so a trip can be carried on later. `TripJourney` holds the whole
flow without a renderer, and `tests/ElDriving.Tests/TripTests.cs` drives it.

### Practice drills

Each drill (`Drills.All`) teaches one concept from one lesson: priority to the right, STOP and give way, traffic lights,
roundabouts, pedestrians, jaywalkers, following distance, obstacles, emergency vehicles, observation, night, rain, fog,
the motorway, herds and tractors, narrow mountain roads, bay parking, parallel parking, breaking down, hill starts
(a hillside town course, `Course.Slope`) and reversing round a corner (`Simulation/Simulation.Manoeuvres.cs`).

* The drill fixes the conditions (hour, weather, disciplined traffic) and runs on a **small closed course** of its own
  (`Simulation/City.Course.cs`): two blocks of streets with the right kind of junctions, two roundabouts, a loop of
  street, country or mountain road, or a short stretch of motorway. No other road exists, so there is nowhere to roam.
* The director stages only the drill's kinds of situation, a set number of times (`Reps`), with short gaps between them.
  The guidance goes round the course until they have all come up.
* The drill ends after the last situation, at the destination or parking space (`Reps = 0`), or when time runs out.
* The debrief looks only at the drill's event codes (`Focus`): ★★★ no fault on them, ★★ a minor one or an unfinished
  drill, ★ a serious or eliminatory one. The best stars for each drill are kept in `localStorage`.
* **Ghost run** (`Simulation/Simulation.Ghost.cs`, `Services/GhostStore.cs`): each drill attempt is recorded at 5 Hz; the
  best completed one (more stars, then less time) is kept with its seed. "Race your ghost" replays the same course with
  that attempt as a see-through vehicle, and the dashboard shows how many seconds you are behind or ahead.

### Live drive architecture

* `City` is an **endless map**, generated lazily from a seed on a 72 m block lattice and cut into regions of
  8 × 8 blocks (576 m). Settlements of four sizes coexist and are linked by roads: a big city at the origin (Dar Lbida:
  boulevards with a planted central reservation and two lanes each way, 6–11 storey blocks downtown), medium cities,
  market towns and villages, with countryside, motorway and mountain passes between them. Every kind of road in the Code
  appears: priority to the right, STOP, give-way, traffic lights, roundabouts, 30/40 zones, zebra crossings, one-way
  streets, the motorway with slip roads, country roads, crests, hairpins and single-lane passages. Roads have heights
  (towns follow the hills too) and the simulation applies gravity on slopes. The simulation keeps the regions near the
  car and forgets the rest.
* **On and beside the road** (`City.Roadside.cs`, `Simulation.Roadside.cs`, `drive/roadside.js`): speed bumps by schools,
  in quiet streets and villages and where a country road enters town, announced by their sign. They jolt the car on its
  springs, and crossing one above 25 km/h is a fault. Fixed speed cameras stand on main roads, at town entrances and on
  the motorway. They flash a car over the limit, and the gendarmerie sometimes runs a radar check before a country-road
  checkpoint. Every 24 blocks or so the motorway has a toll plaza, one of them on the grand tour between the two cities.
  The limit steps down to 40 km/h, the road widens to three booths each way (the Jawaz badge lane on the left), and the
  barrier rises once you stop and pay. Then the lanes close in to two again, so signal and look before you merge.
  Nothing of this exists on the drill courses.
* **The shape of a city** (`City.Shape.cs`): towns are planned in quarters of 4 × 4 blocks, each with a street plan of its
  own (bricks, long blocks, squares, pinwheels, a big park), turned and mirrored at random, inside an uneven outline. Cities
  stand on hills. Rivers run north to south, with quays in town and an arched bridge every few streets. Medium and big
  cities have an expressway on a viaduct: streets pass under it, and it comes down to junctions with lights every eight
  blocks. Big cities also have a boulevard that dives under a hill park, and country roads pass over the motorway. Where
  two roads cross at different heights the node is a `Crossing`: `ZH` and `ZV` are the heights of the road along x and
  along y, and nobody can turn from one to the other. `Warp.cs` and `drive/warp.js` bend the whole plan for the eye.
  `terrain.js` shapes the land and `structures.js` builds what carries the roads.
* **Streaming renderer** (`drive/stream.js`): JS asks .NET for regions (`Region(ri, rj)`) as the car approaches.
  The car's region and its eight neighbours are built in full detail; the next ring is a coarse LOD (16 m terrain grid,
  bare asphalt, plain blocks for buildings). Regions further away are removed from the scene and their geometry is freed.
  Builds run as generator jobs a few milliseconds per frame, nearest first. Parked cars are instanced: full models within
  75 m, box cars beyond. Traffic-light lamps are one instanced mesh per region, and sign faces share one texture atlas.
  The minimap is centred on the car and names the town you are in. For testing, `/drive?force2d` uses the 2D renderer
  and `/drive?debug3d` exposes the renderer state as `window.__eldrive`.
* The default **grand tour** (about 8 km) crosses the big city, takes the motorway to a second city, then the countryside,
  a mountain village and a market town. "Big city only" gives a shorter trip. Before the drive you choose the
  **time of day** (morning rush, midday, evening rush with a low sun, quiet Sunday, night) and **other road users**
  (disciplined, realistic, chaotic). Rush hours bring more traffic and pedestrians, and more mistakes.
* **Day and night** (`Simulation.Clock.cs`, `drive/daylight.js`): the clock starts at the chosen hour and, with
  "Time passes" ticked, runs 24 times faster than real time (an hour every 2½ minutes). Sky, sun, moon and stars, light,
  haze and exposure follow it. Traffic and pedestrians follow the hour too: rush-hour peaks at 8 h and 18 h, empty
  streets late at night. After dark windows light up (about half of the homes, most shops), street lamps glow and
  throw pools of light, and vehicles drive with their lamps on and light cones on the road. F switches the learner's
  dipped headlights; driving in the dark without them is a serious fault.
* **Damage** (`Damage` in `Entities.cs`): every vehicle, parked cars included, keeps the dents of its impacts (where
  it was hit and how hard). The renderer presses them into the body and scrapes the paint; a badly hit car smokes. Damage
  to the learner car's front costs engine power, side damage pulls the steering, and at 100 % the car breaks down.
* **Erratic drivers** (`Simulation.Erratic.cs`, more at night): weaving in the lane, braking for nothing, surging
  ahead, sudden swerves, never signalling. They can crash into other traffic; the examiner points them out, and a
  crash an erratic driver causes while you are stopped or creeping is not counted against you.
* **Car parks and parking** (`City.Parking.cs`, `Simulation.Parking.cs`): some town blocks are surface car parks
  behind a low wall, with rows of bays and a driveway across the pavement. The trip can end with a parking task:
  a bay in a car park (rangement en bataille) or a kerb space between parked cars (créneau). The space is outlined
  in green on the last leg. Park in it, stop, and hold Space (the handbrake) to finish. The examiner checks that the
  car is inside the lines, straight and close to the kerb, and counts the manoeuvres and the signalling. In a car
  park the limit is walking pace.
* `Simulation` runs at the browser's frame rate. JS calls `Tick(dt, keys)` every frame and draws the returned frame JSON.
  The simulation is 2D (top-down). The renderer lifts it into 3D: map (x, y) becomes world (x, height, y).
  The default view is first-person from the driver's seat (left-hand side). It has a steering wheel that follows
  the input, a speedometer, and live rear-view and side mirrors (the near scene rendered to a texture every third frame).
  Click the view for mouse look (pointer lock), or hold J / L to glance left / right. C cycles driver's seat → chase → overhead.
* **Car handling** (`Simulation.cs`): the learner car is a single-track (bicycle) model with tyre slip and a friction
  circle at speed, blending into pure rolling geometry at walking pace. Keys press the pedals progressively; a five-speed
  gearbox with a torque curve, engine braking, rolling and air resistance and gravity on slopes set the pace; brakes
  shift weight forward; the handbrake locks the rear wheels. Steering lock shrinks with speed. The renderer shows the
  body pitching and rolling on its springs, and the engine note follows the gearbox's revs; tyres squeal when sliding.
* **Vehicles** (`CarModels` in `Entities.cs`, `PLAYER_VEHICLES` in `drive/models.js`, `Components/VehicleSelect.razor`): besides the
  four cars, the learner can drive a van (licence B), a motorcycle (A), a 3.5–12 t truck (C) or a minibus (D). Each has its own
  size, mass, power, brakes, steering lock, engine note and first-person view. Trucks and minibuses have the lower speed limits
  of art. 17 and 18 (90 km/h outside towns, 100 km/h on the motorway), a stricter cornering limit and no parking task (the spaces
  are car-sized; the parking drills do not offer them). On the motorcycle, B puts the helmet on (art. 110), and it leans into bends.
* **More vehicles**: a 125 cc scooter, a sport bike, an adventure bike, a cruiser, a 16 t truck and a 10.5 m city bus. The motorcycles also ride in
  the traffic (`VehicleKind.Motorcycle`). Every figure (torque, gears, brakes, tyres, steering, lean) is in `CarModels`.
* **Controls and dynamics** (`Simulation/Simulation.Physics.cs`): automatic, manual, or manual with a clutch that can stall the engine. The
  gamepad's stick and triggers are analog (`DriveAxes`). ABS, stability and traction control; air brakes with lag and pressure, brake heat and
  fade, and a retarder on trucks and buses. Motorcycles have a front and a rear brake, steer by leaning, and fall when the tyres let go.
  Keys: R / V change gear, X clutch, G retarder, Space handbrake (rear brake on a motorcycle). Lights: F dipped headlights,
  T main beam (it lights the road much further and dazzles others), K hazard warning lights, Y headlight flash (held),
  U fog lamps, I warning triangle (set down behind a broken-down vehicle, picked up again); the dashboard shows them, and
  the touch controls have buttons for them.
* **Breakdowns** (`Simulation/Simulation.Breakdown.cs`): the engine can cut out (once, late in a free drive; always in the
  Breaking down drill). The learner coasts out of the traffic and is judged on the hazard lights, where the vehicle comes
  to rest, the triangle, and rejoining once the breakdown service has it running again.
* **Places on the road** (`Simulation/Simulation.Places.cs`): approach speed to blind crests and level crossings,
  dangerous stopping places, groups of pedestrians, road works (works speed limit, sometimes a flagman with STOP / GO),
  tunnels (lights, no overtaking, no stopping) and the courtesy owed by a wide vehicle on a narrow road.
  Cyclists ride in the cycle lanes (`Simulation/Simulation.Cyclists.cs`), and turning right across one is a fault.
* **Road surface** (`Simulation/Simulation.Surface.cs`, `wwwroot/js/drive/roadfx.js`): puddles that fill in the rain and dry slowly, sand drifts from
  the chergui and loose sand on country roads, and the greasy film of the first minutes of rain, each acting on the grip and drag under each
  axle. The renderers draw the patches; the 3D view adds spray, splashes, dust plumes, tyre smoke and skid marks.
* **Keyboard settings** (`Components/DriveSettings.razor`, `wwwroot/js/drive/keybindings.js`): driving and view keys can be
  rebound before a drive. Bindings are saved in `localStorage`, conflicts are blocked, and defaults can be restored; touch
  controls and standard gamepad mappings are unchanged.
* **Collisions** are rigid-body contacts: the car is pushed out of walls, rocks, islands and medians and slides or bounces
  off them (an impulse with restitution and friction, which can also spin it). Parked cars are immovable; moving traffic
  takes part of the blow, then stops with its hazard lights on for a while. Every collision is still eliminatory.
* AI vehicles follow lane-centre paths, obey lights/signs/priority rules, follow each other along their own path
  (Intelligent Driver Model, with a personality per driver: some keep long gaps, some tailgate),
  stop for pedestrians and go around parked obstacles when the opposite lane is clear. They do not enter a junction
  they cannot leave. Traffic mixes cars, petits taxis (which stop at the kerb with hazards to pick people up), scooters,
  vans, trucks and buses; tractors and donkey or horse carts in the country. Carts have no headlights, take fright at the
  horn, and now and then turn off across the road into a field. Cream grand taxis run between the towns and pull up
  wherever someone waves, late and often without a signal. Trucks crawl uphill; drivers overtake slow
  vehicles on the open road (and on the motorway, in the left lane) only with enough clear road ahead. Cars are parked along the kerbs, and they are solid.
  Drivers ease off before bends (looking ahead along their path for curvature), change lanes along a smooth S over a
  few seconds and drift a little about the lane centre (more if distracted). Their bodies dive under braking and lean in bends.
* Some drivers have habits: they run red lights, roll through STOP signs, don't signal, speed, tailgate, force their
  way, cut back in too soon, overtake illegally, are distracted or double-park. The examiner points these out when they
  happen near you (other-…), and notes it when you anticipate them.
* Pedestrians walk the pavements, turn corners and cross at zebras, at lights and at corners. Some are reckless and
  jaywalk mid-block or cross on red.
* Graphics: the time of day sets the sky, the sun and the haze; the sky is reflected in paint and glass. Car bodies are lofted cross-sections (about 2,500 triangles) with lamp clusters, side repeaters, sills,
  arch cladding on crossovers and tailpipes; vans, trucks and buses are extruded side profiles. Each vehicle is at most four
  meshes: every lamp lens shares one shader, which lights each lens by its id (brake, indicators, sirens). Wheels and limbs are instanced and animated.
* Performance: region meshes are cut into 144 m tiles so the camera and the shadow pass skip what they cannot see,
  and the render resolution adapts (down to 0.7 of the screen's) when frames keep running long.
  Shops have awnings and bilingual (French / Arabic) signs.
* Sound is synthesised with WebAudio (no files): engine, tyres and wind, indicator relay, horn, sirens, scooters and
  a city background. It starts on the first key press; N mutes.
* **Director** (`Simulation.Director.cs`): quietly stages situations ahead of the player, chosen from the
  lessons selected before the drive. A car is timed to arrive at the next junction from the right or on the main road,
  a pedestrian steps onto a crossing, a broken-down truck blocks your lane (or theirs) with oncoming traffic,
  an ambulance comes up from behind, or the car in front brakes hard. Out of town: traffic on a roundabout,
  a tractor or cart to overtake (or a slow truck on the motorway), a flock of sheep crossing with its shepherd,
  and a lorry coming the other way at a single-lane mountain passage (uphill or downhill, so you either have
  priority or must wait).
* **Examiner** (`Simulation.Eval.cs`): evaluates continuously. It checks full stops at STOP signs, red lights,
  failing to yield (STOP, give-way, priority to the right), whose space it is when passing an obstacle, oncoming traffic,
  driving on the left, wrong-way one-way streets, speed limits and school zones, pedestrians, following distance,
  indicators, making way for emergency vehicles, the seat belt, the pavement and collisions; and out of town:
  roundabout entry, speed and exit signal, bend speed, continuous lines, overtaking (signal, oncoming traffic,
  moving back in, undertaking), motorway lane discipline, narrow-passage priority and animals; main beam that dazzles
  (`Simulation.Lights.cs`), hazard lights when stranded and not while driving on, bus and cycle lanes (`Simulation.Lanes.cs`),
  level crossings and trams (`Simulation.Lines.cs`). It also notes good decisions.
  Each event links to the lesson that explains the rule.

* **Live judge** (`Simulation.Judge.cs`): the finer points an examiner notes, on top of the rules above.
  * **Observation** (driver's seat view only; the renderer reports where the head is turned): looking left and right
    before give-way junctions (left at roundabouts), the blind spot before moving off, changing lanes or pulling out.
  * **Signalling quality**: late indicators (under 1.5 s before the turn), misleading ones (wrong side, or no turn),
    indicators left on.
  * **Car control**: harsh braking with no hazard to explain it, turning too fast (lateral acceleration), skids, rolling
    back on a slope, reversing along the road (eliminatory on the motorway), unsteady steering.
  * **Stopping position**: past the stop line, too far before a STOP line then rolling over it, on a zebra crossing,
    inside a junction while the exit is blocked, too close behind the car in front in a queue.
  * **Position and lanes**: hugging the centre line, straddling lanes, the wrong lane for a turn, finishing a turn on the
    wrong side.
  * **Anticipation and room for others**: approaching a give-way junction too fast, not slowing for someone waiting at a
    zebra, a gap under two seconds out of town (examiners' rule of thumb for art. 10), passing a scooter, cart or animal
    with less than 1 m, overtaking at a pedestrian crossing, driving abnormally slowly (under 60 km/h on the motorway).
  * **Rules of the Décret 2-10-420** (`Simulation.Judge.Rules.cs`): going through on amber when you could have stopped,
    speeding up while being overtaken, staying in the left lane of a boulevard or motorway, where you stop and park
    (pavement, left side, in the lane, under 5 m / 12 m from a junction), signalling when you rejoin traffic, motorway
    rules (stopping, the hard shoulder, U-turns, merging and leaving), slowing past stopped vehicles, the horn (danger
    only in town, warning out of town, lights at night, no long blasts).
  * **Probationary licence** option: 90 km/h cap everywhere (art. 16).
* **Railways, trams and reserved lanes** (`City.Rail.cs`, `Simulation.Lines.cs`, `Simulation.Lanes.cs`): now and then a country road
  crosses a railway at a level crossing with flashing lights and half-barriers, announced by a warning sign; trains
  come every minute or two, and the lights start about 13 s before the train. Some boulevards of the big cities carry a tram
  down their central reservation; trams have priority at every junction they cross, brake for whatever is on the rails, and
  other traffic waits for both. Only the line nearest the car runs (`Rail` in the frame). Some boulevards keep their outer
  lane for buses (the rest of the traffic uses the inner one) and half the one-way streets have a cycle lane along the
  right-hand kerb; both are painted, and the examiner faults driving in them away from a junction.
* **A living city** (`Simulation.Traffic.cs`, `City.DistrictAt`): every settlement has a centre, a souk, residential
  quarters, an industrial zone of warehouses (bigger towns) and outskirts. Each has its own rhythm hour by hour, for cars
  and for people: rush hours in the centre, the souk packed late morning and evening, residential streets empty by day,
  the industrial zone busy early and dead on Sunday, school gates at opening and closing times, the midday lull of
  Friday prayer, a commute-free Saturday, a slow Sunday morning, and the weekly souk of each town. Traffic is generated
  where it is busy, and the HUD tells you how busy it is and why. The Traffic option only makes it quieter or busier than
  the city's own rhythm.
* **Clock and calendar** (`Simulation.Clock.cs`): by default the drive picks the hour, the day of the week and the season
  (or choose them). The clock runs (24×), passes midnight into the next day, and sunrise and sunset follow the season.
* **Weather** (`Simulation.Weather.cs`, `drive/weather.js`): clear, rain, thunderstorm, fog, the sand-laden chergui wind, or
  dynamic weather (the default): spells that suit the season and the hour (winter rain and dawn fog that burns off by late
  morning, afternoon storms, the summer chergui), changing during the drive, and not the same everywhere (fog lies in the
  countryside and thins over town, low cloud sits on the mountains). The examiner tells you when the weather turns. Rain wets the road (it dries slowly afterwards): about a third less grip and longer
  braking distances, and in a downpour standing water makes the tyres float above about 90 km/h. Fog, rain and sand cut the
  visibility (down to about 60 m in thick fog). Side gusts push the car on open roads. Other drivers slow down, keep longer
  gaps and switch their lights on (the careless ones less so), and fewer people walk about. The examiner expects dipped
  headlights (art. 50), a speed you can stop from within what you can see (art. 11, 12) and a longer gap. The 3D view shows
  rain, blowing sand, fog, grey skies, wet shiny asphalt and lightning with thunder; the 2D map shows rain, fog and flashes.
  * Every remark names the article it comes from. `docs/code-de-la-route.md` lists the decree article by article: what
    is checked, what is only partly checked, and what the simulation cannot check (phones, papers, convoys…).

  The report rates each line of the **examiner's grid** (observation, signalling, speed and distances, position and
  lanes, junctions and priorities, car control, pedestrians and two-wheelers, safety equipment, manoeuvres) and shows the
  **driving data** behind it (speeds, time over the limit, turns signalled, head checks, harsh stops, cornering, time gaps,
  lane keeping). With remarks on, the HUD shows the running score.
* **The examiner, as on test day** (`Simulation.Observation.cs`, `Reaction.cs`, `Sight.cs`, `Examiner.cs`,
  `Verdict.cs`, `Replay.cs`):
  * **Mirrors.** In the driver's seat view the renderer sends where your head points; the examiner turns it into glances
    at the interior mirror (key 2), the door mirrors (1, 3) and over the shoulders (J, L). It expects mirror → signal →
    manoeuvre: a mirror check before signalling, before slowing down, before moving off, before changing lanes or pulling
    out, and the door mirror on the side you turn to.
  * **Reactions.** When the car ahead brakes hard or a pedestrian, child or animal steps into your path, the examiner
    times how long you take to come off the throttle (slow over 1.5 s; quick under 1 s, and anticipating counts).
  * **Seeing to stop.** At night outside town you must be able to stop within your headlights (about 75 m dipped,
    150 m main beam); over the brow of a hill, within the road you can see over it.
  * **Test manoeuvres.** In an ordinary drive the examiner asks, when the street is quiet: an **emergency stop** on
    command (reaction, firm braking, straight line, no locked wheels, then mirrors and blind spot before moving off),
    **pulling up on the right** then **turning the car round** (counting the moves, observation, kerb) or **reversing in a
    straight line** (about 10 m, close to the kerb, slowly, looking back). Hill starts are graded (rolling back, stalling).
  * **Independent driving.** For about 1.2 km the spoken directions stop and the HUD only names where to go; a wrong turn
    is not a fault (the route is replanned), but a lane change at the last moment before the junction is.
  * **Habits.** The same minor fault three times becomes a serious one (*Repeated fault*): an examiner fails a habit, not a slip.
  * **Replay.** The report has a top-down replay of the drive (traffic and pedestrians around you, speed against the
    limit, the faults marked on the time bar); click a remark in the timeline to see the moment it happened.

Scoring (exam practice, not law — the decree sets rules, not a points scale): eliminatory −25, serious −10, minor −3, and
up to +5 for good decisions. One minor fault per 1.5 km driven is free (at most six). A pass needs the destination reached,
no eliminatory fault, no line of the grid with two or more serious faults, and a score of at least 70. Each line of the grid
is rated Dangerous (eliminatory), Insufficient (two serious), Needs work (one serious or three minor), Acceptable, Good or
No remarks.

> Learning aid only — not affiliated with NARSA. Check the official Highway Code (Law 52-05) for legal details.
