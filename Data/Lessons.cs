namespace ElDriving.Data;

public static class Lessons
{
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
    };

    public static Lesson? Get(string id) => All.FirstOrDefault(l => l.Id == id);
}
