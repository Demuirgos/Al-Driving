# ElDriving — Moroccan Highway Code trainer

A Blazor WebAssembly app with **no server side**: lessons, quizzes, a mock theory exam, **practice drills**
(short drives that each teach one skill) and a **live driving evaluation** in a procedurally generated city. Everything runs in the browser,
and progress is saved in `localStorage`.

## Run

```bash
dotnet run --launch-profile http     # http://localhost:5146
```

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
| Lessons (13 modules), sign catalogue, question bank | `Data/` |
| Sign artwork (SVG, shared by lessons and the map) | `Data/SignSvg.cs` |
| Progress (localStorage) | `Services/ProgressService.cs` |
| First-use guide (dismissal saved locally) | `Components/FirstUseGuide.razor` |
| Saved lessons, signs, quiz questions, and lesson notes | `Pages/SavedPage.razor`, `Services/ProgressService.cs` |
| Accessibility settings (text size, contrast, reduced motion) | `Pages/SettingsPage.razor`, `wwwroot/js/accessibility.js` |
| Missed-question review | `Pages/ReviewPage.razor`, `Components/QuizRunner.razor` |
| Adaptive quiz practice | `Pages/AdaptivePracticePage.razor`, `Services/ProgressService.cs` |
| Readiness checklist, topic accuracy, and attempt history | `Pages/ProgressPage.razor`, `Services/ProgressService.cs` |
| Live-drive quick-start guide and personalized debrief recommendation | `Components/DriveTutorial.razor`, `Pages/DrivePage.razor` |
| Contextual content-correction links for lessons and quiz questions | `Components/ContentFeedback.razor`, `Pages/LessonPage.razor`, `Components/QuizRunner.razor` |
| Original animated 2.5D-style road-scene illustrations with reduced-motion support | `Components/LessonIllustration.razor`, `Pages/LessonPage.razor`, `Pages/ExamPage.razor` |
| Installable PWA with an offline app shell and cached study/driving assets | `wwwroot/manifest.webmanifest`, `wwwroot/service-worker.js`, `wwwroot/index.html` |
| Pages: home, lessons, quiz, mock exam (40 Q, 32 to pass), signs, practice drills, live drive (which also runs the drills: `drive?drill=ID`) | `Pages/` |
| Practice drills: the catalogue, and drill mode in the simulation (route, staged situations, end, stars) | `Simulation/Simulation.Drills.cs` |
| Driving simulation, AI traffic, examiner, scenario director | `Simulation/` (namespace `ElDriving.Sim`) |
| 3D renderer (three.js, WebGL 2): main loop, camera, cockpit, input (keyboard, touch, gamepad) | `wwwroot/js/drive.js` |
| Renderer modules: streamed world data (shared with the 2D renderer), region streamer, shared helpers, vehicle and pedestrian models, moving actors, buildings (facade texture atlas), town streets (markings, kerbs, boulevards, parks, signs, lights, street lamps), parked cars and reflections, terrain tiles and country roads, sound, sky through the day, crash damage and headlights, car parks and the parking target | `wwwroot/js/drive/` (`worlddata`, `stream`, `core`, `models`, `actors`, `buildings`, `streets`, `world`, `terrain`, `audio`, `daylight`, `damage`, `parking`) |
| 2D fallback renderer, used when WebGL 2 is unavailable | `wwwroot/js/drive2d.js` |
| three.js r187, vendored (MIT, see its `LICENSE`) | `wwwroot/lib/three/` |

### Practice drills

Each drill (`Drills.All`) teaches one concept from one lesson: priority to the right, STOP and give way, traffic lights,
roundabouts, pedestrians, jaywalkers, following distance, obstacles, emergency vehicles, observation, night, rain, fog,
the motorway, herds and tractors, narrow mountain roads, bay parking and parallel parking.

* The drill fixes the conditions (hour, weather, disciplined traffic) and plans a short route past the right places:
  unmarked junctions, the city's roundabouts, the motorway, the farmland or a single-lane mountain section.
* The director stages only the drill's kinds of situation, a set number of times (`Reps`), with short gaps between them.
  If the destination gets close before they have all come up, the examiner gives a new one.
* The drill ends after the last situation, at the destination or parking space (`Reps = 0`), or when time runs out.
* The debrief looks only at the drill's event codes (`Focus`): ★★★ no fault on them, ★★ a minor one or an unfinished
  drill, ★ a serious or eliminatory one. The best stars for each drill are kept in `localStorage`.

### Live drive architecture

* `City` is an **endless map**, generated lazily from a seed on a 72 m block lattice and cut into regions of
  8 × 8 blocks (576 m). Settlements of four sizes coexist and are linked by roads: a big city at the origin (Dar Lbida:
  boulevards with a planted central reservation and two lanes each way, 6–11 storey blocks downtown), medium cities,
  market towns and villages, with countryside, motorway and mountain passes between them. Every kind of road in the Code
  appears: priority to the right, STOP, give-way, traffic lights, roundabouts, 30/40 zones, zebra crossings, one-way
  streets, the motorway with slip roads, country roads, crests, hairpins and single-lane passages. Roads have heights
  (towns follow the hills too) and the simulation applies gravity on slopes. The simulation keeps the regions near the
  car and forgets the rest.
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
  vans, trucks and buses; tractors and donkey carts in the country. Trucks crawl uphill; drivers overtake slow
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
  moving back in, undertaking), motorway lane discipline, narrow-passage priority and animals. It also notes good decisions.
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
    is checked, what is only partly checked, and what the simulation cannot check (phones, trams, level crossings, rain…).

  The report rates each line of the **examiner's grid** (observation, signalling, speed and distances, position and
  lanes, junctions and priorities, car control, pedestrians and two-wheelers, safety equipment, manoeuvres) and shows the
  **driving data** behind it (speeds, time over the limit, turns signalled, head checks, harsh stops, cornering, time gaps,
  lane keeping). With remarks on, the HUD shows the running score.

Scoring (exam practice, not law — the decree sets rules, not a points scale): eliminatory −25, serious −10, minor −3. A pass needs the destination reached, no eliminatory fault
and a score of at least 70.

> Learning aid only — not affiliated with NARSA. Check the official Highway Code (Law 52-05) for legal details.
