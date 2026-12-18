namespace ElDriving.Data;

// The lessons of the other licence categories. Their text in French and Arabic is in Data/Content/lessons.*.txt, like the rest.
public static partial class Lessons
{
    public static IReadOnlyList<Lesson> Licences { get; } = new List<Lesson>
    {
        new("moto-gear", 14, "Motorcycles: rider, gear and machine", "What protects you, and what to check", "🪖",
            "Helmet and clothing, the checks before a ride, carrying a passenger and the rules that apply to two wheels.",
            new List<LessonSection>
            {
                new("The helmet", """
                    <p>An approved helmet is <strong>compulsory for the rider and the passenger</strong> (art. 110), on every road and for every
                    journey. It protects only if it fits tightly and is <strong>fastened</strong>: an open chin strap lets it fly off at the first impact.</p>
                    <p>Replace a helmet after a violent shock, even if nothing shows, and keep the visor clean.</p>
                    """),
                new("Dress for the fall", """
                    <p>You have no bodywork. Wear gloves, a jacket with long sleeves, strong trousers and shoes that cover the ankles, even in summer.
                    Light or reflective clothing helps drivers to see you: a motorcycle is narrow and easily hidden by a windscreen pillar.</p>
                    """),
                new("Checks before you ride", """
                    <ul>
                      <li><strong>Tyres</strong>: pressure, wear and cuts. Two small patches of rubber hold you on the road.</li>
                      <li><strong>Brakes</strong>: try the front and the rear as you move off.</li>
                      <li><strong>Chain, lights, horn and mirrors</strong>; oil and fuel.</li>
                      <li><strong>The stand</strong>: fold it before you leave. A stand left down can throw you off in a left-hand bend.</li>
                    </ul>
                    """),
                new("Passenger and load", """
                    <p>A passenger sits on a proper seat, with feet on the footrests, and leans with you. With two people the braking distance is
                    longer, the front is lighter and the machine reacts more slowly: adjust the tyres and the suspension, and leave more room.</p>
                    <p>Fix luggage low and close to the machine. Nothing may stick out, hide a lamp or hinder your movements.</p>
                    """),
            },
            new List<string>
            {
                "Helmet on and fastened, rider and passenger, every time.",
                "Gloves, jacket, trousers and shoes, even in summer.",
                "Tyres, brakes, lights, chain and stand before you ride.",
                "With a passenger: longer braking, more room.",
            }, "A"),

        new("moto-ride", 15, "Riding a motorcycle", "Braking, bends and being seen", "🏍️",
            "How to brake with both brakes, take a bend, stay visible in traffic and deal with what a car hardly notices: gravel, paint, wind.",
            new List<LessonSection>
            {
                new("Braking", """
                    <p>Use <strong>both brakes together</strong>. Under braking the weight moves forward: the <strong>front brake does most of the
                    work</strong>, and the rear one steadies the machine. Squeeze progressively; a lever grabbed suddenly can lock the front wheel.</p>
                    <p>Brake with the machine <strong>upright and the handlebar straight</strong>, so before the bend and not in it.</p>
                    """),
                new("Bends", """
                    <p>Slow down before the bend, look <strong>far ahead to where you want to go</strong>, lean with the machine and keep a light,
                    steady throttle. Enter wide enough to see, but never cross the centre line: in a left-hand bend your head can be over the
                    other lane while your wheels are still in yours.</p>
                    """),
                new("Being seen in traffic", """
                    <p>Most collisions with cars happen because the driver did not see the motorcycle. Ride with your <strong>dipped headlight on</strong>,
                    stay out of blind spots and place yourself where you appear in the mirror of the vehicle ahead.</p>
                    <p>At a junction, do not trust a driver who seems to look at you: cover the brakes and be ready to stop. Between lines of
                    stopped cars, a door can open or a car change lane at any moment.</p>
                    """),
                new("What a car hardly notices", """
                    <ul>
                      <li><strong>Painted lines, manhole covers, rails and wet leaves</strong> are slippery, most of all in rain: cross them upright and without braking.</li>
                      <li><strong>Gravel, sand and diesel</strong> in a bend: slow down early.</li>
                      <li><strong>Wind</strong>: expect a push when you pass a lorry, leave a tunnel or ride over a bridge.</li>
                      <li><strong>Rails</strong>: cross them as squarely as you can, so that a wheel does not drop into the groove.</li>
                    </ul>
                    """),
            },
            new List<string>
            {
                "Both brakes, progressively, machine upright.",
                "Slow down before the bend and look where you want to go.",
                "Assume you have not been seen.",
                "Paint, rails, gravel and metal covers: upright and no braking.",
            }, "A"),

        new("heavy", 14, "Driving a heavy vehicle", "Size, weight and brakes", "🚛",
            "For goods vehicles and buses: lower speed limits, blind spots, turning room, air brakes and long descents.",
            new List<LessonSection>
            {
                new("Lower speed limits", """
                    <p>Heavy vehicles have limits of their own. For goods vehicles of <strong>3.5 to 12 t</strong> the limit is <strong>90 km/h</strong>
                    outside towns (art. 17) and <strong>100 km/h</strong> on the motorway (art. 18); passenger vehicles over 3.5 t are also limited to
                    100 km/h on the motorway. Heavier vehicles may be held to lower limits.</p>
                    <p class="note">Check the limit that applies to your vehicle in the official text and on its speed discs.</p>
                    """),
                new("Blind spots and turning room", """
                    <p>A heavy vehicle hides people right in front of the cab, along its right side and behind it. Check every mirror before you move
                    off or turn, and again <strong>during</strong> the turn: a cyclist may have come up on the right.</p>
                    <p>The rear wheels cut the corner and the rear overhang swings out on the other side. Take a wider line, slowly, without
                    surprising the others.</p>
                    """),
                new("Air brakes and retarder", """
                    <p>Air brakes need pressure: do not move off before the gauge shows enough, and <strong>stop at once if the low-pressure warning
                    comes on</strong>. They act after a short delay, which lengthens the stopping distance.</p>
                    <p>On a long descent choose a low gear at the top, use the engine brake or the <strong>retarder</strong>, and save the wheel
                    brakes for short firm applications: overheated brakes fade and no longer hold the vehicle.</p>
                    """),
                new("Sharing the road", """
                    <p>Keep a long gap: the heavier the vehicle, the more energy the brakes must absorb. On narrow roads, slow down, and
                    <strong>pull over where you can</strong> to let faster traffic pass (art. 33).</p>
                    <p>Your height and weight matter too: know them by heart and respect the signs that limit height, width or weight. Your
                    displacement of air and spray can upset two-wheelers: leave them plenty of room.</p>
                    """, new[] { "max-height", "max-weight", "no-trucks" }),
            },
            new List<string>
            {
                "3.5–12 t goods vehicles: 90 km/h outside towns, 100 on the motorway.",
                "Check the right-hand blind spot before and during the turn.",
                "Low air pressure: stop.",
                "Low gear and retarder down long hills.",
                "Know your height, width and weight.",
            }, "CD"),

        new("goods", 15, "Carrying goods", "Load it, secure it, stay awake", "📦",
            "Spreading and securing the load, the weights on the papers, driving time and what to do before every departure.",
            new List<LessonSection>
            {
                new("Loading", """
                    <p>Spread the weight over the whole floor, heavy things <strong>low and near the middle</strong>. A load placed too high makes the
                    vehicle tip over in bends; too far back, it lightens the steering; too far forward, it overloads the front axle.</p>
                    """),
                new("Securing", """
                    <p>A load must not <strong>fall, trail, leak or move</strong>. Braking throws it forward, bends throw it sideways. Use straps, chains,
                    blocks and nets in good condition, cover sand and gravel, and check the fastenings again after a few kilometres.</p>
                    <p>Whatever sticks out at the back must be marked, and lit at night.</p>
                    """),
                new("Weights and papers", """
                    <p>Never exceed the <strong>maximum permitted weight</strong> written on the registration certificate, for the whole vehicle or for
                    an axle. An overloaded vehicle brakes badly, wears its tyres and damages the road, and the fine can come with immobilisation.</p>
                    <p>Besides the usual papers, carry the documents of the transport and of the goods.</p>
                    """),
                new("Driving time and rest", """
                    <p>Professional drivers must respect driving and rest times, recorded by the <strong>tachograph</strong>. They exist because tiredness
                    kills: never tamper with the recorder, and stop before you are tired.</p>
                    <p class="note">Check the current figures for driving and rest times with the Ministry of Transport or your employer.</p>
                    """),
            },
            new List<string>
            {
                "Heavy goods low, centred and spread out.",
                "Strap it so that it cannot fall, trail or move.",
                "Never above the weight on the carte grise.",
                "Respect driving and rest times.",
            }, "C"),

        new("passengers", 15, "Carrying passengers", "Smooth, patient and responsible", "🚌",
            "Stops and doors, gentle driving, children, and what to do with a full vehicle in an emergency.",
            new List<LessonSection>
            {
                new("Stops and doors", """
                    <p>Stop close to the kerb, at the bus stop, so that nobody has to step into the road. <strong>Open the doors only when the vehicle has
                    stopped</strong>, and close them before you move off. Check the mirrors for someone running, or caught in a door.</p>
                    <p>Moving off, signal left and give way: the size of your vehicle does not give you priority.</p>
                    """, new[] { "bus-stop" }),
                new("Gentle driving", """
                    <p>Some passengers stand, others are old or carry children. Brake, accelerate and turn <strong>progressively</strong>, and look far
                    ahead so as to brake rarely. A stop that is ordinary in a car can throw a standing passenger to the floor.</p>
                    """),
                new("Children", """
                    <p>When children get off, they may run across the road <strong>in front of or behind the vehicle</strong>, where other drivers cannot
                    see them. Make them wait until you have left, use the hazard lights as you stop, and look all round before you move.</p>
                    """, new[] { "danger-children" }),
                new("Numbers, luggage and emergencies", """
                    <p>Never carry more people than the registration certificate allows, and keep the aisle and the exits <strong>clear</strong>. Know where the
                    extinguisher, the first-aid kit and the emergency exits are.</p>
                    <p>In a fire or a breakdown on a dangerous spot: stop, switch off, open the doors, take everyone out on the side away from the traffic
                    and <strong>gather them well away from the vehicle</strong>, then call for help.</p>
                    """),
            },
            new List<string>
            {
                "Doors open only when stopped.",
                "Brake and turn gently: some passengers stand.",
                "Children may run out in front of or behind the bus.",
                "Aisle and exits always clear.",
            }, "D"),
    };
}
