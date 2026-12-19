namespace ElDriving.Sim;

/// <summary>
/// Where each of the examiner's remarks comes from in Moroccan law: the Décret n° 2-10-420 of 29 September 2010
/// on the rules of road traffic (applying Loi n° 52-05 portant code de la route). Remarks that are driving-test
/// practice rather than a rule of the decree say so. See docs/code-de-la-route.md for the article-by-article table.
/// </summary>
public sealed partial class Simulation
{
    private static readonly Dictionary<string, string> Articles = new()
    {
        ["seatbelt"] = "Art. 7", ["helmet"] = "Art. 110",
        ["lights"] = "Art. 50", ["no-lights"] = "Art. 50",
        ["lot-speed"] = "Art. 129",
        ["hesitation"] = "Art. 23 (no abnormal slowing) — test practice",
        ["roundabout-yield"] = "Art. 78",
        ["roundabout-speed"] = "Art. 12, 34",
        ["bend-speed"] = "Art. 12, 76",
        ["stop"] = "Art. 38",
        ["red-light"] = "Art. 69",
        ["amber-light"] = "Art. 69",
        ["yield"] = "Art. 77",
        ["priority-right"] = "Art. 36",
        ["box"] = "Art. 5, 69", ["box-block"] = "Art. 5, 69",
        ["signal"] = "Art. 37, 42",
        ["one-way"] = "Art. 79",
        ["left-turn"] = "Art. 35",
        ["speeding"] = "Art. 15, 16, 17, 18, 79",
        ["school"] = "Art. 12, 79",
        ["sidewalk"] = "Art. 95",
        ["line"] = "Art. 6, 85",
        ["oncoming"] = "Art. 25, 27, 29",
        ["wrong-side"] = "Art. 3, 24",
        ["pedestrian"] = "Art. 87, 126",
        ["pedestrian-near"] = "Art. 27, 128",
        ["tailgating"] = "Art. 10",
        ["emergency"] = "Art. 39",
        ["narrow"] = "Art. 77",
        ["lane-signal"] = "Art. 42, 155",
        ["keep-right"] = "Art. 6",
        ["undertake"] = "Art. 24, 28",
        ["overtake-signal"] = "Art. 42",
        ["overtake"] = "Art. 27, 31",
        ["cut-in"] = "Art. 31, 157",
        ["horn"] = "Art. 12, 43",
        ["animals"] = "Art. 12",
        ["park-lines"] = "Art. 85 — test manoeuvre",
        ["park-angle"] = "Test manoeuvre",
        ["park-kerb"] = "Art. 45, 46",
        ["park-moves"] = "Test manoeuvre",
        ["park-signal"] = "Art. 42",
        ["park-reverse"] = "Test manoeuvre", ["parked"] = "Art. 48",
        ["observation"] = "Art. 34, 42",
        ["moving-off"] = "Art. 5, 42",
        ["blind-spot"] = "Art. 42, 155",
        ["signal-late"] = "Art. 42",
        ["signal-wrong"] = "Art. 42",
        ["signal-left-on"] = "Art. 42",
        ["approach-speed"] = "Art. 12, 34",
        ["stop-position"] = "Art. 38",
        ["stop-line"] = "Art. 69",
        ["crosswalk-stop"] = "Art. 87",
        ["queue-gap"] = "Art. 10 — test practice",
        ["harsh-brake"] = "Art. 2, 11 — test practice",
        ["corner-speed"] = "Art. 12",
        ["skid"] = "Art. 12",
        ["bike-fall"] = "Art. 12",
        ["rollback"] = "Art. 2 — test practice",
        ["reverse-road"] = "Art. 5, 152",
        ["weaving"] = "Art. 3 — test practice",
        ["centre"] = "Art. 3",
        ["straddle"] = "Art. 6",
        ["cut-corner"] = "Art. 35",
        ["turn-lane"] = "Art. 35, 6",
        ["zebra-approach"] = "Art. 126",
        ["too-slow"] = "Art. 18, 23",
        ["horn-town"] = "Art. 43, 44",
        ["close-pass"] = "Art. 27",
        ["overtake-crossing"] = "Art. 127",
        ["being-overtaken"] = "Art. 32",
        ["park-junction"] = "Art. 48",
        ["park-left"] = "Art. 46",
        ["stop-lane"] = "Art. 46, 47",
        ["stop-danger"] = "Art. 47", ["crest-speed"] = "Art. 12", ["rail-approach"] = "Art. 12",
        ["pedestrian-group"] = "Art. 13", ["cyclist"] = "Art. 40, 112", ["flash"] = "Art. 44", ["flash-held"] = "Art. 44",
        ["fog-lamps"] = "Art. 50", ["fog-lamps-on"] = "Art. 50",
        ["breakdown-lane"] = "Art. 52, 153", ["breakdown-place"] = "Art. 47, 52", ["breakdown-pulled-over"] = "Art. 52, 153",
        ["triangle"] = "Art. 53, 54", ["no-triangle"] = "Art. 53, 54", ["triangle-left"] = "Art. 54",
        ["works-speed"] = "Art. 89–91", ["works"] = "Art. 89–91", ["flagman"] = "Art. 92",
        ["tunnel-lights"] = "Art. 97", ["tunnel-overtake"] = "Art. 98", ["tunnel-stop"] = "Art. 99",
        ["wide-vehicle"] = "Art. 33", ["wide-let-pass"] = "Art. 33",
        ["hill-start"] = "Test practice", ["reverse-corner"] = "Test practice",
        ["rejoin-signal"] = "Art. 42",
        ["motorway-stop"] = "Art. 152, 153",
        ["emergency-lane"] = "Art. 152",
        ["motorway-uturn"] = "Art. 152",
        ["merge-speed"] = "Art. 154",
        ["merge-yield"] = "Art. 154",
        ["exit-lane"] = "Art. 154",
        ["stopped-vehicle"] = "Art. 12, 128",
        ["animal-near"] = "Art. 27",
        ["horn-long"] = "Art. 43",
        ["weather-speed"] = "Art. 11, 12",
        ["wet-speed"] = "Art. 11 — no figure in the decree; examiner practice",
        ["weather"] = "Art. 11, 12",
    };

    /// <summary>The decree's articles behind a remark (null for information and stage notices).</summary>
    public static string? ArticleOf(string code)
    {
        if (Articles.TryGetValue(code, out var a)) return a;
        if (code.StartsWith("collision")) return "Art. 2, 10";
        if (code.StartsWith("hit-ped")) return "Art. 2, 126";
        return null;
    }

    /// <summary>
    /// The lesson that teaches a remark. Most remarks name it where they are made; the remarks that belong to the later
    /// lessons (observation, motorway, country roads, weather, parking) are routed here.
    /// </summary>
    private static string LessonFor(string code, string given) => code switch
    {
        "observation" or "moving-off" or "blind-spot" => "observation",
        "motorway-stop" or "emergency-lane" or "motorway-uturn" or "merge-speed" or "merge-yield" or "exit-lane"
            or "undertake" => "motorway",
        _ when code.StartsWith("toll-", StringComparison.Ordinal) => "motorway",
        "bend-speed" or "animals" or "animal-near" or "narrow" or "crest-speed" or "pedestrian-group" or "wide-vehicle" or "wide-let-pass" => "country",
        "breakdown-lane" or "breakdown-place" or "breakdown-pulled-over" or "triangle" or "no-triangle" or "triangle-left" => "emergency",
        "fog-lamps" or "fog-lamps-on" or "flash" or "flash-held" or "tunnel-lights" => "weather",
        "weather-speed" or "wet-speed" or "weather" or "lights" or "no-lights" or "skid" => "weather",
        "parked" or "lot-speed" or "park-left" or "park-junction" or "stop-lane" or "rejoin-signal" => "parking",
        _ when code.StartsWith("park-", StringComparison.Ordinal) => "parking",
        _ => given,
    };

    /// <summary>Does the planned route turn left at the next junction?</summary>
    private bool NextTurnIsLeft()
    {
        if (Route.Count < 2 || Route[0] != Nav.Toward) return false;
        var a = City.Nodes[Route[0]].Pos; var dOut = City.Nodes[Route[1]].Pos - a;
        if (dOut.Length < 1e-3) return false;
        dOut = dOut * (1 / dOut.Length);
        return Vec2.Dot(Nav.TravelDir, dOut) < 0.5 && Vec2.Cross(Nav.TravelDir, dOut) < 0;
    }

    /// <summary>
    /// The speed limit that applies to the learner on an edge: the sign, capped for the class of vehicle outside towns
    /// (Art. 17) and on the motorway (Art. 18), and at 90 km/h on probation (Art. 16).
    /// </summary>
    public int LimitFor(Edge e)
    {
        int cap = e.Zone switch
        {
            Zone.City => int.MaxValue,
            Zone.Motorway => Player.Profile.MotorwayLimit,
            _ => Player.Profile.OpenRoadLimit
        };
        if (Config.Probationary) cap = Math.Min(cap, 90);
        return Math.Min(e.SpeedLimit, cap);
    }
}
