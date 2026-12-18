namespace ElDriving.Data;

public static partial class Lessons
{
    /// <summary>The lessons every candidate needs, whatever the licence (and all of those of category B).</summary>
    public static IReadOnlyList<Lesson> All { get; } = new List<Lesson>
    {
        new("basics", 1, "Foundations of Moroccan road law", "The Code de la route, your licence and your papers", "📘",
            "Who makes the rules, which documents you must carry, how the points licence works and the golden rule: drive on the right.",
            new List<LessonSection>
            {
                new("The Highway Code (Code de la route)", """
                    <p>Road traffic in Morocco is governed by <strong>Law n° 52-05 on the Highway Code</strong> (<em>Code de la route</em>),
                    in force since October 2010, together with its implementing decrees. It defines the rules of the road, the driving licence,
                    vehicle requirements, and offences and penalties.</p>
                    <p>Road safety policy, driving licences and the driving-test system are managed by
                    <strong>NARSA</strong> (<em>Agence Nationale de la Sécurité Routière</em>). Roadside checks are carried out by the
                    <strong>Police</strong> in towns and the <strong>Gendarmerie Royale</strong> outside towns.</p>
                    """),
                new("Drive on the right", """
                    <p>In Morocco you drive on the <strong>right-hand side</strong> of the road and overtake on the <strong>left</strong>.
                    Keep as far right as is safe, especially before bends, the top of hills and whenever visibility is poor.</p>
                    <p>A continuous white centre line may never be crossed or straddled. A dashed line may be crossed to overtake or to turn
                    when it is safe to do so.</p>
                    """),
                new("Documents to carry", """
                    <p>Whenever you drive you must be able to present:</p>
                    <ul>
                      <li>your <strong>driving licence</strong> (<em>permis de conduire</em>) valid for the vehicle category;</li>
                      <li>the vehicle's <strong>registration certificate</strong> (<em>carte grise</em>);</li>
                      <li>a valid <strong>insurance certificate</strong> (<em>attestation d'assurance</em>) — third-party insurance is compulsory;</li>
                      <li>the <strong>technical inspection</strong> certificate (<em>visite technique</em>) for vehicles that require it.</li>
                    </ul>
                    """),
                new("Licence categories", """
                    <p>The most common categories are <strong>A</strong> (motorcycles), <strong>B</strong> (cars and light vehicles up to
                    3.5 t and up to 8 passenger seats besides the driver), <strong>C</strong> (heavy goods vehicles), <strong>D</strong>
                    (buses and coaches) and the <strong>E</strong> categories for towing heavy trailers.</p>
                    <p>To obtain the B licence you must pass a <strong>theory test</strong> (traffic rules and signs) and then a
                    <strong>practical test</strong> (manoeuvres and driving in traffic).</p>
                    """),
                new("The points licence (permis à points)", """
                    <p>The Moroccan licence works with <strong>points</strong>. A full licence carries <strong>30 points</strong>.
                    A newly qualified driver receives a <strong>probationary licence</strong> (<em>permis probatoire</em>) with a reduced
                    capital of points during the probation period.</p>
                    <p>Each offence removes points according to its seriousness. When the balance reaches zero the licence is
                    <strong>cancelled</strong> and you must wait before sitting the tests again. Points can be recovered over time without
                    offences or by attending an awareness course.</p>
                    """),
                new("Fines (amendes transactionnelles)", """
                    <p>Offences (<em>contraventions</em>) are grouped into classes. Higher classes are the most serious — for example
                    running a red light, ignoring a STOP sign or failing to give way. Payment can be immediate (with a reduced, fixed amount)
                    or later. Very serious offences (drink-driving, causing injury, dangerous driving) are <em>délits</em> handled by the courts,
                    with possible licence suspension and imprisonment.</p>
                    <p class="note">Amounts and point deductions change over time: always check the current figures with NARSA or the official code.</p>
                    """),
            },
            new List<string>
            {
                "Law 52-05 is the Moroccan Highway Code; NARSA manages road safety and licences.",
                "Drive on the right, overtake on the left.",
                "Carry licence, carte grise, insurance and technical-inspection certificate.",
                "Full licence = 30 points; new drivers start on a probationary licence with fewer points.",
            }),

        new("signs", 2, "Road signs", "Shapes, colours and what they demand", "🛑",
            "Learn to read a sign from its shape and colour before you even see the symbol, and master the signs that control junctions.",
            new List<LessonSection>
            {
                new("Read the shape first", """
                    <ul>
                      <li><strong>Red triangle</strong> (point up): <em>danger</em> — something ahead requires extra care.</li>
                      <li><strong>Red circle</strong>: <em>prohibition</em> — something is forbidden (speed above a value, entry, overtaking…).</li>
                      <li><strong>Blue circle</strong>: <em>obligation</em> — you must do this (direction, minimum speed…).</li>
                      <li><strong>Blue square/rectangle</strong>: <em>information</em> (one-way, parking, crossing, hospital…).</li>
                      <li><strong>Octagon, inverted triangle, yellow diamond</strong>: <em>priority</em> signs.</li>
                    </ul>
                    """, new[] { "danger-generic", "all-prohibited", "straight-mandatory", "parking" }),
                new("STOP", """
                    <p>The red octagon requires a <strong>complete stop</strong> at the stop line (or at the edge of the junction if there is
                    no line). Your wheels must stop turning — slowing down is not enough. Then you <strong>give way to all traffic</strong>
                    on the road you are entering, from both sides, before moving off.</p>
                    <p>Failing to stop at a STOP sign is one of the faults that immediately fail the practical test.</p>
                    """, new[] { "stop" }),
                new("Give way (Cédez le passage)", """
                    <p>The inverted triangle means you must <strong>give way</strong> to traffic on the road you are joining. Unlike STOP,
                    you only have to stop if a vehicle is coming. Slow down, look left and right, and enter only if no one will have to
                    brake because of you.</p>
                    """, new[] { "yield" }),
                new("Priority road", """
                    <p>The <strong>yellow diamond</strong> tells you that you are on a priority road: vehicles on side roads must give way
                    to you at the next junctions. It stays valid until the <strong>end-of-priority</strong> sign (diamond with black bars).
                    The triangle with a thick vertical bar announces a single junction where you have priority.</p>
                    """, new[] { "priority-road", "end-priority", "priority-intersection" }),
                new("Junction with priority to the right", """
                    <p>The triangle with an <strong>X</strong> warns of a junction where the general rule applies: <strong>priority to the
                    right</strong>. Slow down and be ready to give way to anyone arriving from your right.</p>
                    """, new[] { "danger-priority-right" }),
                new("Traffic lights", """
                    <ul>
                      <li><strong>Red</strong>: stop at the line; do not cross it.</li>
                      <li><strong>Amber (steady)</strong>: stop, unless you are so close that stopping safely is impossible.</li>
                      <li><strong>Green</strong>: you may go, if the junction is clear — never enter if you would block it.</li>
                      <li><strong>Flashing amber</strong>: proceed with extra caution; the signs and priority rules apply.</li>
                    </ul>
                    <p>Order of authority: <strong>police officer's signals</strong> &gt; <strong>traffic lights</strong> &gt; <strong>signs</strong> &gt; general rules.</p>
                    """, new[] { "danger-lights" }),
                new("No entry and one-way streets", """
                    <p>The red disc with a white bar means <strong>no entry</strong> (<em>sens interdit</em>) for all vehicles — you will
                    see it at the exit end of a one-way street. The blue rectangle with a white arrow indicates a <strong>one-way street</strong>
                    you may enter.</p>
                    """, new[] { "no-entry", "one-way" }),
                new("Narrow passages", """
                    <p>Where a road is too narrow for two vehicles, signs settle who goes first: the red-bordered circle with a
                    red arrow means <strong>you must give way to oncoming traffic</strong>; the blue square with a white arrow means
                    <strong>you have priority over oncoming traffic</strong>.</p>
                    """, new[] { "yield-oncoming", "priority-oncoming", "danger-narrow" }),
            },
            new List<string>
            {
                "Triangle = danger, red circle = prohibition, blue circle = obligation, blue square = information.",
                "STOP = full stop at the line, then give way to everyone.",
                "Give way = stop only if necessary.",
                "Police officer > traffic lights > signs > general rules.",
            }),

        new("priorities", 3, "Junctions & priority rules", "Who goes first — and when the space is yours", "🔀",
            "Priority to the right, STOP and give-way junctions, roundabouts and lights. Knowing when to wait — and when to go — is the heart of the test.",
            new List<LessonSection>
            {
                new("The general rule: priority to the right", """
                    <p>At a junction with <strong>no sign, no light and no officer</strong>, you must give way to vehicles arriving
                    from your <strong>right</strong> (<em>priorité à droite</em>). Vehicles arriving from your left must give way to you.</p>
                    <p>Approach every unmarked junction at a speed that lets you stop. If a car comes from your right, it goes first —
                    even if you are on what looks like a bigger street.</p>
                    """, new[] { "danger-priority-right" }),
                new("STOP and give-way junctions", """
                    <p>A STOP or give-way sign on your approach removes your priority: you must let <strong>every</strong> vehicle on the
                    other road pass, whether it comes from the left or the right. Drivers on that other road (often marked with the
                    yellow diamond) keep going.</p>
                    <p>Conversely, when <em>you</em> are on the priority road, use your priority calmly: hesitating or stopping for no reason
                    confuses the drivers who are correctly waiting for you.</p>
                    """, new[] { "stop", "yield", "priority-road" }),
                new("Roundabouts in Morocco", """
                    <p>At most roundabouts a <strong>give-way sign</strong> at each entry gives priority to vehicles <strong>already on the
                    roundabout</strong>: wait for a gap before entering, then signal right before your exit.</p>
                    <p>Be careful: where <strong>no give-way sign</strong> is posted at the entry, the general rule (priority to the right)
                    applies, which means vehicles <em>entering</em> have priority over those on the ring. Always read the signs and watch
                    the behaviour of other drivers.</p>
                    """, new[] { "danger-roundabout", "roundabout-mandatory", "yield" }),
                new("Entering a junction", """
                    <p>Even with a green light or priority, <strong>never enter a junction you cannot leave</strong>. If traffic ahead is
                    stopped, wait before the line so you do not block crossing traffic.</p>
                    <p>When turning left, give way to oncoming vehicles going straight on or turning right, and to pedestrians crossing the
                    road you are turning into.</p>
                    """),
                new("Vehicles with absolute priority", """
                    <p>Emergency vehicles (police, gendarmerie, ambulances, fire service) using their <strong>siren and flashing lights</strong>
                    have priority over everyone. Make way for them as soon as you can do so safely.</p>
                    """),
                new("Leaving a car park or private access", """
                    <p>When you come out of a private driveway, car park, petrol station or dirt track, you must give way to all users of the
                    road — including pedestrians on the pavement.</p>
                    """),
            },
            new List<string>
            {
                "No sign, no light: give way to the RIGHT.",
                "STOP / give way: everyone on the other road goes first.",
                "On the priority road, use your priority — don't hesitate.",
                "Roundabout with give-way signs: those on the ring have priority.",
                "Never enter a junction you can't clear.",
            }),

        new("speed", 4, "Speed limits & safe distances", "How fast, how far behind, how long to stop", "⏱️",
            "The general speed limits, why stopping distance grows so fast with speed, and the 2-second rule.",
            new List<LessonSection>
            {
                new("General speed limits for cars", """
                    <table class="table">
                      <tr><th>Where</th><th>Limit</th></tr>
                      <tr><td>Inside built-up areas (<em>agglomération</em>)</td><td><strong>60 km/h</strong> unless signs say otherwise</td></tr>
                      <tr><td>Outside built-up areas</td><td><strong>100 km/h</strong></td></tr>
                      <tr><td>Motorways (<em>autoroutes</em>)</td><td><strong>120 km/h</strong></td></tr>
                    </table>
                    <p>Signs can lower the limit — for example 40 or 30 km/h near schools, markets or dangerous junctions. Heavy vehicles have
                    lower limits. A limit is a maximum, not a target: adapt your speed to rain, fog, night, traffic and the road surface.</p>
                    """, new[] { "speed-60", "speed-100", "speed-120", "motorway" }),
                new("Stopping distance", """
                    <p><strong>Stopping distance = reaction distance + braking distance.</strong></p>
                    <ul>
                      <li><strong>Reaction distance</strong>: about one second passes before you even press the brake — at 60 km/h that is about
                      <strong>17 m</strong> travelled.</li>
                      <li><strong>Braking distance</strong> grows with the <em>square</em> of speed: double the speed ≈ four times the braking
                      distance. On a wet road it can roughly double again.</li>
                    </ul>
                    <p>At 60 km/h on a dry road a car typically needs around 35 m to stop; at 100 km/h, more than 80 m.</p>
                    """),
                new("The 2-second rule", """
                    <p>The law asks for a distance that lets you stop safely if the vehicle in front brakes suddenly (art. 10) without
                    giving a figure; instructors use the two-second rule of thumb. Keep at least <strong>two seconds</strong> between you and the vehicle in front: when it passes a landmark, you should be
                    able to say “one thousand one, one thousand two” before you reach it. Increase the gap in rain, at night, behind
                    motorcycles and heavy vehicles.</p>
                    <p>If the car ahead brakes suddenly, the gap is the only thing that lets you stop in time. Following too closely is the main
                    cause of rear-end collisions.</p>
                    """),
                new("Too slow can also be wrong", """
                    <p>Driving abnormally slowly without reason disrupts traffic. On motorways, a minimum speed applies in the left lane, and
                    blue circular signs can impose a minimum speed.</p>
                    """, new[] { "min-speed-30" }),
            },
            new List<string>
            {
                "60 km/h in town, 100 outside, 120 on motorways — unless signs say otherwise.",
                "Stopping distance = reaction + braking; braking grows with speed squared.",
                "Keep at least 2 seconds behind the vehicle ahead.",
            }),

        new("sharing", 5, "Lanes, overtaking & passing oncoming traffic", "Keep right, signal, and know whose space it is", "↔️",
            "Lane discipline, indicators, overtaking rules and — very important in old medinas and narrow streets — who must give way when the road is blocked.",
            new List<LessonSection>
            {
                new("Keep right and signal", """
                    <p>Keep to the right of your lane. Use your <strong>indicators</strong> early before every change of direction, lane change,
                    moving off from the kerb and before leaving a roundabout. Signalling does not give you priority — it informs others.</p>
                    """),
                new("Overtaking", """
                    <p>Overtake on the <strong>left</strong>, after checking mirrors and blind spot, signalling, and making sure the way is clear
                    far enough ahead. Overtaking is <strong>forbidden</strong>:</p>
                    <ul>
                      <li>across a continuous line or where a no-overtaking sign applies;</li>
                      <li>near the top of a hill, in a bend or anywhere visibility is insufficient;</li>
                      <li>at or just before junctions and pedestrian crossings;</li>
                      <li>when the vehicle ahead is itself overtaking or signalling a left turn.</li>
                    </ul>
                    <p>When you are being overtaken, keep right and do not speed up.</p>
                    """, new[] { "no-overtaking" }),
                new("Passing oncoming traffic (le croisement)", """
                    <p>When you meet an oncoming vehicle you must keep to the right and leave enough lateral space. When the road is
                    <strong>narrowed by an obstacle</strong> (parked vehicle, works, broken-down truck):</p>
                    <ul>
                      <li>If the obstacle is <strong>on your side</strong>, the free space belongs to the oncoming driver: <strong>stop behind the
                      obstacle and give way</strong> before going around it.</li>
                      <li>If the obstacle is <strong>on the other side</strong>, the oncoming driver must wait for you — continue at a moderate speed.</li>
                    </ul>
                    <p>On narrow mountain roads, the vehicle going <strong>downhill</strong> gives way to the vehicle going uphill (it is easier to
                    restart downhill). Light vehicles give way to heavy ones when one has to reverse. Signs may settle priority explicitly.</p>
                    """, new[] { "yield-oncoming", "priority-oncoming" }),
                new("Changing lanes", """
                    <p>Before moving sideways: mirror, blind spot, indicator, then move gradually. Vehicles already in the lane you want to join
                    have priority.</p>
                    """),
            },
            new List<string>
            {
                "Signal every change of direction early.",
                "Overtake on the left, never across a continuous line or near hills, bends and junctions.",
                "Obstacle on YOUR side → you give way to oncoming traffic.",
                "Obstacle on THEIR side → they wait for you.",
                "Narrow mountain road: downhill gives way to uphill.",
            }),

        new("vulnerable", 6, "Pedestrians, cyclists & school zones", "Protect those who have no bodywork", "🚸",
            "Pedestrian crossings, children, two-wheelers and animals: how to anticipate and protect the most vulnerable road users.",
            new List<LessonSection>
            {
                new("Pedestrian crossings", """
                    <p>A pedestrian who is <strong>on a zebra crossing, or clearly about to step onto it</strong>, has priority. Slow down as you
                    approach every crossing, be ready to stop, and stop before the crossing — never on it. Never overtake a vehicle that has
                    slowed or stopped before a crossing: it may be hiding a pedestrian.</p>
                    <p>When turning into a side road, give way to pedestrians crossing it.</p>
                    """, new[] { "pedestrian-crossing", "danger-pedestrians" }),
                new("Children and school zones", """
                    <p>Near schools, speed is often reduced to <strong>30 or 40 km/h</strong>. Children are unpredictable and hard to see between
                    parked cars. Watch for balls, bicycles and school buses, and slow down further at entry and exit times.</p>
                    """, new[] { "danger-children", "speed-30" }),
                new("Pavements are for pedestrians", """
                    <p>Never drive or stop on the pavement. When you leave a driveway, you cross the pavement: pedestrians walking there have
                    priority.</p>
                    """),
                new("Cyclists and motorcyclists", """
                    <p>Two-wheelers are fragile and can wobble. The law forbids passing them — or pedestrians, riders,
                    animals and animal-drawn carts — with <strong>less than 1 m</strong> to the side (Décret 2-10-420, art. 27); leave more when you
                    are going fast or the wind is strong — and check your mirrors and blind spot for them
                    before turning or opening a door.</p>
                    """),
                new("Animals and carts", """
                    <p>On rural roads you may meet animal-drawn carts, herds or stray animals. Slow down, do not use the horn close to
                    animals, and overtake only with plenty of space.</p>
                    """),
            },
            new List<string>
            {
                "A pedestrian on (or about to use) a crossing has priority — stop.",
                "Never overtake a vehicle stopped before a crossing.",
                "School zones: slow down, expect children.",
                "Never pass a two-wheeler, pedestrian, rider or animal with less than 1 m to the side (art. 27).",
            }),

        new("emergency", 7, "Emergency vehicles, breakdowns & accidents", "Make way, protect, alert, help", "🚑",
            "What to do when you hear a siren, when your car breaks down, and how to react at the scene of an accident.",
            new List<LessonSection>
            {
                new("Emergency vehicles", """
                    <p>Police, gendarmerie, ambulances and fire engines using <strong>sirens and flashing lights</strong> have absolute priority.
                    As soon as you hear or see one:</p>
                    <ul>
                      <li>stay calm, check your mirrors to see where it is coming from;</li>
                      <li><strong>move as far to the right</strong> as you safely can and slow down, stopping if necessary;</li>
                      <li>never brake sharply in front of it and do not follow it to get through traffic;</li>
                      <li>at a red light, do not force your way across the junction — move only if you can do so safely.</li>
                    </ul>
                    """),
                new("Breaking down", """
                    <p>If your car breaks down, try to get it off the carriageway. Switch on your <strong>hazard lights</strong>, put on a
                    high-visibility vest if you have one, get passengers out on the side away from traffic, and place the <strong>warning
                    triangle</strong> about 30 m behind the vehicle (further on fast roads) so others are warned in time.</p>
                    """),
                new("At an accident: Protect – Alert – Help", """
                    <ol>
                      <li><strong>Protect</strong>: park safely, hazard lights on, mark the area so there is no second accident.</li>
                      <li><strong>Alert</strong>: call the emergency services. In Morocco: <strong>19</strong> Police (in towns),
                      <strong>177</strong> Gendarmerie Royale (outside towns), <strong>15</strong> Protection civile (fire &amp; ambulance).
                      Give the location, the number of victims and their condition.</li>
                      <li><strong>Help</strong>: reassure victims, keep them warm, do not move an injured person unless there is an immediate danger
                      (fire, risk of being hit). Do not give them anything to drink.</li>
                    </ol>
                    """),
                new("Minor accident between drivers", """
                    <p>For material damage only, drivers can fill in the joint accident report (<em>constat amiable</em>) together, then move the
                    vehicles so they do not block traffic.</p>
                    """),
            },
            new List<string>
            {
                "Siren + lights: move right, slow down, let it pass.",
                "Breakdown: hazards, vest, passengers safe, triangle ~30 m behind.",
                "Accident: Protect, Alert (19 / 177 / 15), Help.",
                "Don't move the injured unless they are in immediate danger.",
            }),

        new("safety", 8, "Alcohol, phone, seat belt & penalties", "The behaviours that kill — and what they cost", "🍷",
            "The rules on alcohol, drugs, phones, seat belts and child restraints, plus how fatigue affects driving.",
            new List<LessonSection>
            {
                new("Alcohol and drugs", """
                    <p>Moroccan law sets a very low blood-alcohol limit of <strong>0.2 g/l</strong> — in practice, <strong>do not drink at all
                    before driving</strong>. Driving under the influence of alcohol or drugs is a criminal offence (<em>délit</em>) with heavy
                    fines, licence suspension or cancellation, loss of points, and possible imprisonment. Refusing a test is punished like a
                    positive result.</p>
                    <p>Some medicines also impair driving: check the packaging for warnings.</p>
                    """),
                new("Mobile phone", """
                    <p>Using a <strong>hand-held phone while driving is forbidden</strong>. Even hands-free, a conversation divides your attention
                    and lengthens your reaction time. Stop in a safe place before calling, texting or using apps.</p>
                    """),
                new("Seat belts and children", """
                    <p>The <strong>seat belt is compulsory</strong> for the driver and passengers. Fasten it before moving off — even for short
                    journeys in town. Young children must travel in the <strong>rear</strong> seats in a restraint adapted to their size;
                    children under 10 must not sit in the front seat.</p>
                    <p>Motorcyclists and their passengers must wear an approved <strong>helmet</strong>.</p>
                    """),
                new("Fatigue", """
                    <p>Drowsiness causes a large share of accidents on long journeys. Take a break at least every <strong>2 hours</strong>; at the
                    first signs (yawning, heavy eyes, drifting) stop somewhere safe and rest.</p>
                    """),
                new("Penalties overview", """
                    <p>Penalties combine <strong>fines</strong>, <strong>point deductions</strong>, and for serious offences
                    <strong>immobilisation of the vehicle</strong>, <strong>suspension or cancellation of the licence</strong> and court
                    sentences. Repeat offences are punished more severely.</p>
                    <p class="note">This app is a learning aid. Always confirm legal amounts with NARSA or the official texts.</p>
                    """),
            },
            new List<string>
            {
                "Blood-alcohol limit 0.2 g/l — in practice zero.",
                "No hand-held phone while driving.",
                "Seat belt for everyone; children under 10 in the back.",
                "Break every 2 hours on long trips.",
            }),

        new("observation", 9, "Mirrors, blind spots & observation", "See first, then move", "👀",
            "Where to look, when to look and how to prove to the examiner that you did: mirrors, blind spots, junction checks and the mirror–signal–manoeuvre routine.",
            new List<LessonSection>
            {
                new("Why observation comes first", """
                    <p>The decree asks you, again and again, to <strong>make sure a manoeuvre is safe before you make it</strong>: before moving
                    off or reversing (art. 5), before overtaking (art. 27), when approaching a junction (art. 34) and before turning, slowing
                    down or changing lanes (art. 42). You can only be sure if you have looked.</p>
                    <p>The examiner cannot read your mind: they judge your observation by <strong>your eyes and your head</strong>. A check that
                    is not visible did not happen.</p>
                    """),
                new("Mirrors", """
                    <p>Adjust the interior mirror and both door mirrors <strong>before moving off</strong>, after the seat. Then use them
                    constantly:</p>
                    <ul>
                      <li>every few seconds in traffic, so you always know what is behind you;</li>
                      <li><strong>always</strong> before you slow down, signal, change lane, turn or open the door;</li>
                      <li>before braking, so you know whether the car behind is too close.</li>
                    </ul>
                    """),
                new("Blind spots", """
                    <p>Mirrors do not show everything. Beside the car and a little behind it there is a <strong>blind spot</strong> on each side
                    where a car, a motorbike or a cyclist can hide completely.</p>
                    <p>Before moving off, changing lane, merging onto a motorway (art. 155) or pulling out round an obstacle, give a quick
                    <strong>look over your shoulder</strong> on that side. Quick means quick: half a second, then eyes back to the front.</p>
                    """),
                new("Mirror – signal – manoeuvre", """
                    <ol>
                      <li><strong>Mirror</strong>: check what is behind and beside you.</li>
                      <li><strong>Signal</strong> early enough for others to understand (art. 42).</li>
                      <li><strong>Look</strong>: blind spot on the side you are moving to.</li>
                      <li><strong>Manoeuvre</strong>: only if it is still safe, and switch the indicator off afterwards.</li>
                    </ol>
                    <p>The same routine works for turning, changing lane, overtaking, pulling over and moving off from the kerb.</p>
                    """),
                new("At junctions", """
                    <p>At a STOP, a give-way line or a junction with priority to the right, look <strong>left, right, then left again</strong>
                    before you go: the first look tells you what is coming, the last one confirms it is still clear. Look along the pavements
                    and the crossings too: pedestrians step out from behind parked cars and buses.</p>
                    <p>Slow down enough to <em>have time</em> to look. Looking without seeing (a head movement with no time to take in what is
                    there) is the most common cause of collisions at junctions.</p>
                    """, new[] { "stop", "yield", "danger-priority-right" }),
                new("In the live drive", """
                    <p>Drive in the <strong>driver's seat view</strong> (camera key C). Move the mouse, or press <kbd>J</kbd> and <kbd>L</kbd>,
                    to glance left and right. The examiner watches your head: before moving off, at give-way junctions and before lane
                    changes. In the other camera views observation cannot be assessed.</p>
                    """),
            },
            new List<string>
            {
                "Mirrors before every slowing, signal, turn or lane change.",
                "A quick look over the shoulder covers the blind spot.",
                "Mirror – signal – look – manoeuvre.",
                "At junctions: left, right, left again — and the pavements.",
                "A check the examiner cannot see does not count.",
            }),

        new("motorway", 10, "Motorway driving", "Join, cruise and leave safely", "🛣️",
            "How a motorway differs from other roads: joining at the right speed, lane discipline, what is forbidden, and how to leave.",
            new List<LessonSection>
            {
                new("A road with its own rules", """
                    <p>The motorway (<em>autoroute</em>) starts at the blue motorway sign and ends at the same sign crossed out. It has its own
                    chapter in the decree (art. 147 – 157). You enter and leave <strong>only by the slip roads</strong> (art. 148).
                    Pedestrians, animals and vehicles that cannot keep up with the traffic are not allowed on it, and driving lessons may
                    not be given there: you will drive on it for the first time after your test, so learn the rules now.</p>
                    """, new[] { "motorway", "motorway-end" }),
                new("Speed", """
                    <ul>
                      <li>Maximum <strong>120 km/h</strong> for cars (art. 18), lower where signs say so.</li>
                      <li><strong>90 km/h</strong> at most on a probationary licence (art. 16).</li>
                      <li>In normal traffic do not drive below <strong>60 km/h</strong> (art. 18): a very slow car is a danger on a road where
                      everyone else is fast.</li>
                    </ul>
                    <p>At 120 km/h you cover 33 m every second. Keep at least two seconds behind the vehicle in front, and more in rain.</p>
                    """, new[] { "speed-120" }),
                new("Joining", """
                    <p>The slip road and its acceleration lane are there to let you <strong>reach the speed of the traffic</strong> before you
                    join it (art. 154):</p>
                    <ol>
                      <li>accelerate firmly on the slip road;</li>
                      <li>signal left, check your mirror and look over your left shoulder (art. 155);</li>
                      <li><strong>give way</strong> to the traffic already on the motorway and slot into a gap;</li>
                      <li>do not stop at the end of the lane unless there is really no gap.</li>
                    </ol>
                    """),
                new("Lane discipline", """
                    <p>Keep to the <strong>right-hand lane</strong>. The lanes to the left are for overtaking (art. 6): use them, then come back
                    to the right without cutting in on the vehicle you passed (art. 157). Never overtake on the right (art. 24). When someone
                    overtakes you, keep your speed steady and do not accelerate (art. 32).</p>
                    """),
                new("Forbidden on the motorway", """
                    <p>Art. 152 forbids: <strong>stopping and parking</strong>, <strong>U-turns</strong>, <strong>reversing</strong>, crossing
                    the central reservation and driving on the <strong>hard shoulder</strong> (<em>bande d'arrêt d'urgence</em>). The hard
                    shoulder is for real emergencies only.</p>
                    <p>If you must stop (breakdown, illness): hazard lights, as far right as possible, everyone out on the side away from the
                    traffic and behind the barrier, then warn the traffic and call for help (art. 153).</p>
                    """),
                new("Leaving", """
                    <p>Move into the right-hand lane well before your exit, signal right and <strong>slow down on the exit lane</strong>, not
                    on the motorway itself (art. 154). Missed your exit? Carry on to the next one: never reverse or turn round.</p>
                    <p>After a long stretch at 120 km/h, 60 km/h feels slow: check your speedometer when you are back on ordinary roads.</p>
                    """),
            },
            new List<string>
            {
                "Enter and leave only by the slip roads.",
                "Reach the traffic's speed on the slip road, then give way and merge.",
                "Keep right; the left lanes are for overtaking.",
                "120 km/h maximum (90 on probation), no slower than 60 in normal traffic.",
                "No stopping, U-turns, reversing or hard shoulder.",
            }),

        new("country", 11, "Country & mountain roads", "Bends, hills, narrow roads and animals", "⛰️",
            "Outside the towns the dangers change: sharp bends, steep hills, single-lane sections, slow vehicles and herds on the road.",
            new List<LessonSection>
            {
                new("Leaving town", """
                    <p>The town's name crossed out marks the end of the built-up area: the general limit becomes <strong>100 km/h</strong>
                    (art. 17) unless signs say otherwise. Entering the next town, the limit drops back to 60 km/h at its name sign.</p>
                    <p>100 km/h is a maximum. On a narrow, winding or busy road, the safe speed is often much lower (art. 11).</p>
                    """, new[] { "agglo-start", "agglo-end" }),
                new("Bends and crests", """
                    <p>Slow down <strong>before</strong> the bend, while the car is still straight, then keep a steady speed through it and
                    accelerate gently on the way out. Braking hard in the middle of a bend can make the car slide. Keep well to the right:
                    the oncoming driver may be cutting the corner.</p>
                    <p>Never overtake where you cannot see far enough ahead: in a bend, at the top of a hill or where the centre line is
                    continuous (art. 29).</p>
                    """, new[] { "danger-bend-right", "danger-bend-left" }),
                new("Steep hills", """
                    <p>Going down, use a <strong>lower gear</strong> so the engine holds the car back, and brake in firm, short applications
                    rather than riding the brakes all the way down: hot brakes lose their power. Going up, keep enough speed and do not let
                    the car roll back when you move off.</p>
                    """, new[] { "danger-descent" }),
                new("Narrow roads and single-lane sections", """
                    <p>Where the road is too narrow for two vehicles, signs tell you who goes first (art. 77): the white arrow on blue gives you
                    priority over oncoming traffic, the red-ringed sign tells you to wait for it. Without signs on a mountain road, the
                    vehicle <strong>going downhill stops first</strong> (art. 26): it is easier to start again downhill than uphill.</p>
                    <p>Before a narrow section, look far ahead: if someone is already in it, wait at its entrance.</p>
                    """, new[] { "danger-narrow", "priority-oncoming", "yield-oncoming" }),
                new("Animals, carts and tractors", """
                    <p>The warning triangle with an animal means herds or wild animals can be on the road. Slow right down when you see them,
                    be ready to stop, and pass at walking pace with plenty of room: at least <strong>1 m</strong> from animals, riders, carts and
                    two-wheelers (art. 27). Animals are unpredictable and a loud horn close by can scatter them in front of you.</p>
                    <p>Tractors and donkey carts are slow: overtake them only where you can see the road is clear far enough ahead.</p>
                    """, new[] { "danger-animals" }),
            },
            new List<string>
            {
                "100 km/h outside towns — a maximum, not a target.",
                "Brake before the bend, not in it.",
                "Low gear going down a steep hill.",
                "Narrow sections: follow the priority signs; without them the downhill vehicle stops first.",
                "Animals and carts: slow right down and pass with at least 1 m.",
            }),

        new("weather", 12, "Night, weather & visibility", "See and be seen", "🌧️",
            "Headlights, rain, fog, sand wind and darkness: how each one changes what you can see, how well the car grips and how far it needs to stop.",
            new List<LessonSection>
            {
                new("Headlights", """
                    <p>Switch on your <strong>dipped headlights</strong> from dusk to dawn and whenever visibility is poor: rain, fog, falling
                    snow, blowing sand (art. 50). Lights are as much for others to see you as for you to see.</p>
                    <p>Outside towns, main beam helps on dark roads, but dip your lights as soon as you meet or follow another vehicle so you
                    do not dazzle its driver (art. 51).</p>
                    """),
                new("Adapt your speed to what you can see", """
                    <p>Art. 11 sums up bad-weather driving: you must always be able to <strong>stop within the distance you can see to be
                    clear</strong>. In fog that may be 50 m; at night it is the reach of your headlights. If you cannot see far, you cannot go
                    fast, whatever the speed limit.</p>
                    """),
                new("Rain", """
                    <ul>
                      <li>A wet road has much less grip: braking distances can be <strong>half as long again or double</strong>.</li>
                      <li>The first rain after a dry spell is the most slippery: dust and oil float on the water.</li>
                      <li>At speed in standing water the tyres can ride up on a film of water (<em>aquaplaning</em>): the steering goes light.
                      Ease off the accelerator, hold the wheel straight and do not brake hard.</li>
                      <li>Leave at least <strong>three seconds</strong> to the vehicle in front.</li>
                    </ul>
                    """),
                new("Fog and sand wind", """
                    <p>In <strong>fog</strong>, dipped headlights (and fog lamps if fitted); main beam bounces back off the fog and blinds you.
                    Slow down, keep a long gap and do not hang on to the tail lights in front.</p>
                    <p>The <strong>chergui</strong>, the hot wind from the desert, carries sand that cuts visibility and pushes the car sideways
                    on open roads and bridges. Slow down, hold the wheel firmly and expect gusts when you pass a lorry or leave a sheltered
                    stretch.</p>
                    """),
                new("Night", """
                    <ul>
                      <li>Pedestrians, cyclists and carts without lights are very hard to see: slow down where they may be.</li>
                      <li>When an oncoming car dazzles you, look towards the right-hand edge of the road and slow down.</li>
                      <li>Do not drive faster than your headlights reach.</li>
                      <li>Tiredness comes sooner at night: stop and rest at the first signs.</li>
                    </ul>
                    <p>In town at night, use the lights rather than the horn to warn other drivers (art. 44).</p>
                    """),
            },
            new List<string>
            {
                "Dipped headlights from dusk to dawn and in rain, fog or sand.",
                "Dip your main beam when meeting or following someone.",
                "Always be able to stop within the distance you can see.",
                "Wet road: braking distances up to double; three-second gap.",
                "Fog: no main beam, slow down, long gap.",
            }),

        new("parking", 13, "Stopping, parking & manoeuvres", "Where, how and when to stop", "🅿️",
            "Where stopping and parking are allowed, the places where they never are, and how to park in a bay and parallel to the kerb.",
            new List<LessonSection>
            {
                new("Where to stop", """
                    <p>Stop or park on the <strong>right-hand side</strong> in your direction of travel, close and parallel to the kerb, on the
                    shoulder where there is one (art. 45). Before you pull in: mirror, signal right, slow down progressively.</p>
                    """, new[] { "parking" }),
                new("Places where you must never stop", """
                    <ul>
                      <li>on the pavement, a cycle track or the left-hand side of a two-way road; double parking (art. 46);</li>
                      <li>on or just before a pedestrian crossing (art. 87);</li>
                      <li>near a junction: keep at least <strong>5 m</strong> away, and more where the decree or the signs require (art. 48);</li>
                      <li>where you would hide signs or block the view: bends, the top of a hill, bridges (art. 47);</li>
                      <li>on the motorway, except in an emergency (art. 152).</li>
                    </ul>
                    <p>The red-ringed blue sign with one bar forbids parking; with a cross it forbids stopping as well.</p>
                    """, new[] { "no-parking", "no-stopping" }),
                new("Parking in a bay (rangement en bataille)", """
                    <ol>
                      <li>In a car park drive at walking pace (art. 129): people walk between the cars.</li>
                      <li>Signal, and position the car so it has room to swing: about a car's width away from the bays.</li>
                      <li>Turn in when your mirror is level with the near line of the bay, watching both sides.</li>
                      <li>Straighten up inside the lines and stop before the end of the bay; handbrake.</li>
                    </ol>
                    """),
                new("Parallel parking (créneau)", """
                    <ol>
                      <li>Signal right and stop alongside the car in front of the space, about a metre away from it.</li>
                      <li>Look all round, then reverse slowly in a straight line.</li>
                      <li>When the back of your car passes the other car's rear bumper, steer fully towards the kerb.</li>
                      <li>When the car is at about 45°, steer the other way to bring the front in.</li>
                      <li>Finish parallel to the kerb, close to it but not touching, with room left in front and behind.</li>
                    </ol>
                    <p>Go slowly: the examiner accepts small corrections, not touching the kerb or other cars.</p>
                    """),
                new("Moving off again", """
                    <p>Moving off from the kerb is rejoining the traffic: mirrors, a look over your left shoulder, signal left (art. 42) and
                    give way to everyone already on the road.</p>
                    """),
            },
            new List<string>
            {
                "Stop on the right, parallel and close to the kerb.",
                "Never on pavements, crossings, the left side or double-parked.",
                "Keep at least 5 m from junctions.",
                "Walking pace in car parks.",
                "Moving off: mirror, shoulder check, signal, give way.",
            }),
    };

    /// <summary>The course for a licence category: the common lessons, then those of the vehicle.</summary>
    public static IReadOnlyList<Lesson> For(string licence) => licence is "B" or "" ? All : [.. All, .. Licences.Where(l => l.Licences.Contains(licence))];

    public static Lesson? Get(string id) => All.FirstOrDefault(l => l.Id == id) ?? Licences.FirstOrDefault(l => l.Id == id);
}
