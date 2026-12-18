namespace ElDriving.Data;

/// <summary>One question at a station of the vehicle checks: a picture, what you do, and why. Choice 0 is the right one (the page shuffles them).</summary>
public sealed record CheckTask(string Id, string Picture, string Question, string[] Choices, string Explain);

/// <summary>A station of the vehicle checks: the dashboard, the tyres, under the bonnet.</summary>
public sealed record CheckStation(string Id, string Title, string Emoji, string Intro, CheckTask[] Tasks);

/// <summary>One step of the cockpit drill, done in the driver's seat before the engine starts.</summary>
public sealed record CockpitStep(string Id, string Text);

/// <summary>An order the cockpit drill must keep: <see cref="First"/> before <see cref="Then"/>, and why.</summary>
public sealed record CockpitRule(string First, string Then, string Why);

/// <summary>
/// The checks before setting off (/checks), a drill done standing by the car rather than on the road: the cockpit drill in the
/// right order, the dashboard warning lights, the tyres, and the levels under the bonnet. Its stars are kept with the
/// drills' under <see cref="DrillId"/>.
/// </summary>
public static class VehicleChecks
{
    public const string DrillId = "vehicle-checks";

    /// <summary>The cockpit drill, in a good order.</summary>
    public static IReadOnlyList<CockpitStep> Cockpit { get; } = new CockpitStep[]
    {
        new("doors", "Check that every door is shut"),
        new("seat", "Seat: press the clutch to the floor with your knee still a little bent"),
        new("head", "Head restraint: its top level with the top of your head"),
        new("wheel", "Steering wheel: your wrists rest on its top with your arms out straight"),
        new("mirrors", "Mirrors: the interior one, then the two door mirrors"),
        new("belt", "Seat belt: flat across the hips and the shoulder, not twisted"),
        new("neutral", "Handbrake on, gear lever in neutral (P with an automatic)"),
        new("start", "Start the engine and watch the warning lights go out"),
    };

    /// <summary>What the order must respect; anything else may come in any order.</summary>
    public static IReadOnlyList<CockpitRule> CockpitRules { get; } = new CockpitRule[]
    {
        new("seat", "mirrors", "Set the seat before the mirrors: moving the seat changes what the mirrors show."),
        new("seat", "wheel", "Set the seat before the steering wheel: the wheel is adjusted to where you sit."),
        new("seat", "head", "Set the head restraint once you sit where you will drive: it is placed for your head in that position."),
        new("seat", "belt", "Fasten the belt once the seat is set: moving the seat afterwards leaves it slack or too tight."),
        new("neutral", "start", "Handbrake on and gear in neutral before the engine starts, so the car cannot jump forward."),
        new("belt", "start", "Belt on before the engine starts: then you are ready to drive."),
        new("mirrors", "start", "Set the mirrors before you start: once you drive, there is no time to adjust them."),
    };

    private const string LightQuestion = "This light comes on while you are driving. What do you do?";
    private const string Stop = "Stop as soon as it is safe and switch off the engine";
    private const string Soon = "Drive on carefully and have it checked soon";
    private const string Fine = "Nothing is wrong: it shows that something is switched on";
    private static string[] Light(string right) => new[] { right }.Concat(new[] { Stop, Soon, Fine }.Where(c => c != right)).ToArray();

    public static IReadOnlyList<CheckStation> Stations { get; } = new CheckStation[]
    {
        new("dashboard", "Dashboard warning lights", "🚨",
            "Red means stop, amber means have it checked, green and blue tell you something is on.",
            new CheckTask[]
            {
                new("oil", "light-oil", LightQuestion, Light(Stop),
                    "Oil pressure. Without oil pressure the engine is destroyed within minutes: stop, switch off, check the level, and do not drive on if the light stays on."),
                new("coolant", "light-coolant", LightQuestion, Light(Stop),
                    "Engine temperature. The engine is overheating: stop and switch off. Do not open the coolant cap while it is hot."),
                new("brake", "light-brake", LightQuestion, Light(Stop),
                    "Brake system. If the handbrake is off, the brake fluid may be low or the brakes faulty: stop and do not drive on."),
                new("battery", "light-battery", LightQuestion, Light(Stop),
                    "Battery charge. The battery is no longer being charged, and the engine will soon cut out: stop safely and get help."),
                new("engine", "light-engine", LightQuestion, Light(Soon),
                    "Engine fault. The engine still runs but a fault has been found: drive gently and have it checked soon. If it flashes, stop."),
                new("abs", "light-abs", LightQuestion, Light(Soon),
                    "ABS. The brakes still work, but the wheels can lock under hard braking: leave more room and have it checked."),
                new("tyres", "light-tyres", LightQuestion, Light(Soon),
                    "Tyre pressure. A tyre has lost air: slow down and check the pressures as soon as you can."),
                new("main-beam", "light-main-beam", LightQuestion, Light(Fine),
                    "Main beam (blue). Your full headlights are on: dip them for oncoming traffic and for the car you follow."),
                new("dipped", "light-dipped", LightQuestion, Light(Fine),
                    "Dipped headlights (green). They are on, as they should be at night, in rain and in tunnels."),
            }),

        new("tyres", "Tyres", "🛞",
            "Your only contact with the road: a few square centimetres each. Look at them before every trip.",
            new CheckTask[]
            {
                new("tread", "tyre-tread",
                    "The tread has worn down to the small bars at the bottom of its grooves. You…",
                    new[] { "Have the tyre replaced before driving on it", "Drive on: it still has grooves", "Let some air out to widen the grip" },
                    "The bars in the grooves (about 1.6 mm high) mark the wear limit. A tyre worn down to them grips badly in the wet and must be replaced."),
                new("bulge", "tyre-bulge",
                    "There is a bulge on the side of a tyre. You…",
                    new[] { "Fit the spare wheel: the tyre could burst", "Pump it up harder", "Drive slowly to the next town on it" },
                    "A bulge means the inside of the tyre is damaged, often after hitting a kerb or a pothole. It can burst at any moment: do not drive on it."),
                new("pressure", "tyre-pressure",
                    "When and how do you check the tyre pressures?",
                    new[] { "With the tyres cold, to the figures in the handbook or on the label in the door frame",
                            "Right after a long drive at speed", "Only when a tyre looks flat" },
                    "Warm tyres read high. The right pressures are in the handbook, often also on a label in the door frame or the fuel flap, with higher figures for a loaded car. The spare wheel too."),
                new("uneven", "tyre-uneven",
                    "One edge of a front tyre is much more worn than the other. You…",
                    new[] { "Have the wheel alignment checked", "Do nothing: tyres always wear like that", "Swap it with the spare and forget it" },
                    "Wear on one edge shows that the wheels are out of line (or the pressure is wrong). It ruins tyres fast and can make the car pull to one side."),
            }),

        new("bonnet", "Under the bonnet and the lights", "🔧",
            "Check the levels on level ground with the engine cold, and the lights before you leave.",
            new CheckTask[]
            {
                new("oil-level", "dipstick-low",
                    "The oil on the dipstick is below the MIN mark. You…",
                    new[] { "Top up with the right oil, a little at a time, until it is between MIN and MAX",
                            "Fill it well above MAX to be safe", "Wait for the oil light to come on" },
                    "Check on level ground, a few minutes after stopping the engine, and wipe the dipstick before reading it. Too little oil wears the engine; too much harms it too."),
                new("coolant-hot", "coolant-hot",
                    "The engine is hot and you want to check the coolant. You…",
                    new[] { "Wait for the engine to cool down before opening the cap", "Open the cap at once to let the steam out", "Pour cold water over the engine" },
                    "The hot coolant is under pressure: it can spurt out and burn you. Open the cap only when the engine is cold, then top up between MIN and MAX."),
                new("brake-fluid", "brake-fluid-low",
                    "The brake fluid has dropped below MIN. You…",
                    new[] { "Have the brakes checked: it can mean worn pads or a leak", "Top it up with water", "Nothing: it only matters in the rain" },
                    "The level falls slowly as the brake pads wear, and quickly with a leak. Either way the brakes need a mechanic. Never put water in the brake circuit."),
                new("brake-lights", "brake-lights",
                    "Alone, how do you check that your brake lights work?",
                    new[] { "Press the brake in front of a wall or a shop window and look at the reflection", "Brake hard on the road and see if anyone flashes", "You cannot check them alone" },
                    "A reflection behind you, or someone standing behind the car, shows the brake lights, the indicators and the rear lights. Walk round the car to check the others."),
            }),
    };

    /// <summary>Every question of the checks, cockpit drill aside.</summary>
    public static int TaskCount => Stations.Sum(s => s.Tasks.Length);

    /// <summary>The cockpit rules an order breaks (the steps by id, in the order chosen).</summary>
    public static IEnumerable<CockpitRule> Broken(IReadOnlyList<string> order) =>
        CockpitRules.Where(r => order.IndexOf(r.First) is var a && order.IndexOf(r.Then) is var b && a >= 0 && b >= 0 && a > b);

    /// <summary>Three stars with no mistake, two with up to three, one beyond.</summary>
    public static int Stars(int mistakes) => mistakes == 0 ? 3 : mistakes <= 3 ? 2 : 1;

    private static int IndexOf(this IReadOnlyList<string> list, string id)
    {
        for (int i = 0; i < list.Count; i++) if (list[i] == id) return i;
        return -1;
    }
}
