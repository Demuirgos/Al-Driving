namespace ElDriving.Sim;

public enum DrillPlace { Town, Motorway, Country, Mountain }

/// <summary>
/// A short drive that practises one concept: the route passes the right kind of places, the examiner stages only that kind
/// of situation, a few times in a row, and the debrief looks at that concept alone.
/// </summary>
/// <param name="Focus">Event codes that belong to the concept; a trailing * matches a prefix.</param>
/// <param name="Reps">How many staged situations end the drill; 0 = the drill ends at the destination (or the parking space).</param>
public sealed record Drill(
    string Id, string Title, string Emoji, string Lesson, string Concept, string Goal, string[] Steps,
    ScenarioType[] Scenarios, int Reps, string[] Focus,
    DrillPlace Place = DrillPlace.Town, int TimeOfDay = 1, int Weather = 0, int Parking = 0, int Minutes = 3)
{
    public bool IsFocus(string code) => Focus.Any(f => f.EndsWith('*') ? code.StartsWith(f[..^1], StringComparison.Ordinal) : code == f);
}

public static class Drills
{
    private static readonly string[] Crash = { "collision*", "hit-ped*" };

    public static IReadOnlyList<Drill> All { get; } = new List<Drill>
    {
        new("priority-right", "Priority to the right", "🔀", "priorities",
            "At a junction with no sign and no light, the vehicle on your right goes first.",
            "Cross three unmarked junctions. Give way to the cars that come from your right; keep going when they come from your left.",
            new[] { "Slow down well before each unmarked junction.", "Look right first: that is the car you must let pass.",
                    "A car from your left must wait for you: do not stop for it." },
            new[] { ScenarioType.PriorityRight, ScenarioType.FromLeft }, 3,
            new[] { "priority-right", "yield", "priority-taken", "approach-speed", "hesitation", "box" }.Concat(Crash).ToArray()),

        new("stop-yield", "STOP and give way", "🛑", "signs",
            "STOP means a full stop at the line; the give-way triangle means stop only if someone is coming.",
            "Three junctions with a STOP or give-way sign, and traffic on the main road.",
            new[] { "STOP: wheels completely still at the line, even if the road looks empty.",
                    "Give way: slow right down and be ready to stop; go only when the road is clear.",
                    "Let every vehicle on the main road pass before you pull out." },
            new[] { ScenarioType.CrossStop, ScenarioType.CrossYield }, 3,
            new[] { "stop", "stop-position", "yield", "approach-speed", "box" }.Concat(Crash).ToArray()),

        new("traffic-lights", "Traffic lights", "🚦", "signs",
            "Red means stop at the line; amber means stop unless you are too close to stop safely; green means go — if the junction is clear.",
            "Three junctions with traffic lights. Watch for the driver who runs the red.",
            new[] { "As you approach, ask yourself: could I still stop if it turned amber now?",
                    "Stop behind the line, not on the crossing.",
                    "On green, glance left and right before entering: not everybody stops." },
            new[] { ScenarioType.LightCross, ScenarioType.RedRunner }, 3,
            new[] { "red-light", "amber-light", "stop-line", "box", "box-block", "red-runner" }.Concat(Crash).ToArray()),

        new("roundabout", "Roundabouts", "⭕", "priorities",
            "Traffic already on the ring has priority; signal right before your exit.",
            "Two roundabouts with traffic on the ring.",
            new[] { "Slow down on the approach and look left: that is where the traffic comes from.",
                    "Enter only when there is a gap.", "Signal right just after the exit before yours." },
            new[] { ScenarioType.Roundabout }, 2,
            new[] { "roundabout-yield", "roundabout-speed", "signal", "signal-wrong", "signal-left-on" }.Concat(Crash).ToArray()),

        new("pedestrians", "Pedestrian crossings", "🚶", "vulnerable",
            "A pedestrian on or at a zebra crossing has priority: slow down as you approach and stop to let them cross.",
            "Three zebra crossings where somebody wants to cross.",
            new[] { "Slow down as you approach every crossing: someone may step out.",
                    "Stop before the crossing, not on it, and wait until they have reached the pavement.",
                    "Never overtake a vehicle that has stopped at a crossing." },
            new[] { ScenarioType.Pedestrian }, 3,
            new[] { "pedestrian", "zebra-approach", "crosswalk-stop", "overtake-crossing", "hit-ped*" }),

        new("jaywalkers", "Expect the unexpected", "🏃", "vulnerable",
            "In busy streets people step out between parked cars: drive at a speed that lets you stop in time.",
            "A busy street where three people will step out where you do not expect them.",
            new[] { "Watch the gaps between parked cars and the feet under them.",
                    "A ball, a child or a door opening: cover the brake.", "Lower speed means a much shorter stopping distance." },
            new[] { ScenarioType.Jaywalker }, 3,
            new[] { "jaywalker", "pedestrian-near", "harsh-brake", "hit-ped*" }),

        new("following", "Safe following distance", "↔️", "speed",
            "Keep at least two seconds behind the vehicle ahead, so you can stop if it brakes hard.",
            "Follow other cars; three of them will brake suddenly.",
            new[] { "Pick a landmark: count “one thousand one, one thousand two” after the car ahead passes it.",
                    "If you reach the landmark before you finish counting, drop back.", "Brake firmly but progressively." },
            new[] { ScenarioType.LeadBrake }, 3,
            new[] { "tailgating", "distance", "harsh-brake", "queue-gap" }.Concat(Crash).ToArray()),

        new("obstacles", "Obstacles and oncoming traffic", "🚧", "sharing",
            "When an obstacle is on your side, oncoming traffic goes first; when it is on theirs, you go first.",
            "Three streets blocked by a stopped vehicle, on your side or on the other.",
            new[] { "See the obstacle early and slow down.", "On your side: wait behind it, well back, until the way is clear.",
                    "Pass with room to spare and signal as you pull out and back in." },
            new[] { ScenarioType.ObstacleMine, ScenarioType.ObstacleTheirs }, 3,
            new[] { "obstacle", "oncoming", "overtake-signal", "rejoin-signal", "close-pass", "line" }.Concat(Crash).ToArray()),

        new("emergency", "Emergency vehicles", "🚑", "emergency",
            "Make way for an ambulance, police car or fire engine with its siren on: move right and slow down or stop.",
            "Two ambulances will come up behind you with their sirens on.",
            new[] { "Check your mirrors often: you may hear the siren before you see it.",
                    "Move to the right and slow down or stop where it is safe.", "Never brake sharply in front of it." },
            new[] { ScenarioType.Emergency }, 2,
            new[] { "emergency" }.Concat(Crash).ToArray()),

        new("observation", "Look before you go", "👀", "observation",
            "Mirrors and head checks: look left, right and left again at junctions, and check your blind spot before moving off or changing position.",
            "Three give-way and STOP junctions. Drive in the driver's seat view and glance with the mouse or J and L.",
            new[] { "Before moving off: mirror, look over your left shoulder.",
                    "At each junction: left, right, left again — before you enter.", "The examiner only counts the checks they can see." },
            new[] { ScenarioType.CrossYield, ScenarioType.CrossStop, ScenarioType.PriorityRight }, 3,
            new[] { "observation", "moving-off", "blind-spot", "lane-signal" }.Concat(Crash).ToArray()),

        new("night", "Driving at night", "🌙", "weather",
            "From dusk to dawn: dipped headlights on, a speed that lets you stop within what you can see, and an eye out for pedestrians.",
            "A drive across town at night. Pedestrians will cross where you may not see them coming.",
            new[] { "Switch on your headlights (F) before you move off.", "Slow down in dark streets.",
                    "At night in town, the lights replace the horn." },
            new[] { ScenarioType.Pedestrian, ScenarioType.Jaywalker }, 3,
            new[] { "lights", "no-lights", "horn-town", "pedestrian", "jaywalker", "zebra-approach", "hit-ped*" },
            TimeOfDay: 4),

        new("rain", "Braking in the rain", "🌧️", "weather",
            "A wet road grips much less: lower speed, three seconds to the car in front, and gentle braking.",
            "A drive in the rain behind other cars; three of them will brake suddenly.",
            new[] { "Headlights on in the rain.", "Leave at least three seconds to the car in front.",
                    "Brake earlier and more gently than in the dry." },
            new[] { ScenarioType.LeadBrake }, 3,
            new[] { "weather-speed", "wet-speed", "weather", "tailgating", "distance", "skid", "lights", "no-lights", "harsh-brake" }.Concat(Crash).ToArray(),
            Weather: 1),

        new("fog", "Fog", "🌫️", "weather",
            "In fog you must be able to stop within the distance you can see: dipped headlights, low speed, long gaps.",
            "A drive in thick fog with pedestrians and slowing traffic.",
            new[] { "Dipped headlights on (F); never main beam in fog.", "If you can see 50 m, you must be able to stop in 50 m.",
                    "Do not follow the tail lights in front too closely." },
            new[] { ScenarioType.Pedestrian, ScenarioType.LeadBrake }, 3,
            new[] { "weather-speed", "weather", "lights", "no-lights", "tailgating", "pedestrian", "hit-ped*" }.Concat(Crash).ToArray(),
            Weather: 3),

        new("motorway", "Joining and leaving the motorway", "🛣️", "motorway",
            "Reach the traffic's speed on the slip road, give way and merge; keep right; move right early and slow down on the exit lane.",
            "From the city, take the motorway to the next town and leave it there.",
            new[] { "On the slip road: accelerate, signal left, mirror and blind spot, then merge.",
                    "Keep to the right-hand lane except to overtake.", "Signal right before the exit; slow down on the exit lane." },
            new[] { ScenarioType.CutIn, ScenarioType.SlowVehicle }, 0,
            new[] { "merge-speed", "merge-yield", "keep-right", "undertake", "too-slow", "speeding", "exit-lane", "lane-signal",
                    "blind-spot", "motorway-stop", "emergency-lane", "motorway-uturn", "cut-in", "cut-in-calm", "being-overtaken", "overtake" }
                .Concat(Crash).ToArray(),
            Place: DrillPlace.Motorway, Minutes: 6),

        new("country", "Herds and tractors", "🐑", "country",
            "On country roads, animals and slow vehicles share the road: slow down early, give them room and overtake only where you can see.",
            "A country road across the farmland, with a herd crossing and a slow vehicle ahead.",
            new[] { "Warning triangle with an animal: be ready to stop.", "Pass animals at walking pace with at least 1 m of room.",
                    "Overtake a tractor only on a straight with a broken line and nobody coming." },
            new[] { ScenarioType.Animals, ScenarioType.SlowVehicle }, 2,
            new[] { "animals", "animal-near", "overtake", "overtake-signal", "rejoin-signal", "line", "close-pass", "bend-speed", "horn" }.Concat(Crash).ToArray(),
            Place: DrillPlace.Country, Minutes: 3),

        new("mountain", "Narrow mountain roads", "⛰️", "country",
            "Where the road narrows to one lane, the priority signs say who goes first; without signs, the vehicle going downhill stops first.",
            "A mountain road with a single-lane section and a lorry coming the other way.",
            new[] { "Look for the narrow-road warning and the priority sign before the section.",
                    "Red arrow on your side: wait at the entrance until the oncoming vehicle is through.",
                    "White arrow on blue: you go first, but slowly and ready to stop." },
            new[] { ScenarioType.NarrowUphill, ScenarioType.NarrowDownhill }, 1,
            new[] { "narrow", "bend-speed", "line", "oncoming" }.Concat(Crash).ToArray(),
            Place: DrillPlace.Mountain, Minutes: 3),

        new("park-bay", "Parking in a bay", "🅿️", "parking",
            "Into a bay between two parked cars, straight and inside the lines.",
            "Drive to the nearby car park and park in the marked bay. Hold Space (handbrake) to finish.",
            new[] { "Walking pace in the car park.", "Swing wide, then turn in when your mirror passes the near line.",
                    "Straighten inside the lines; small corrections are fine." },
            Array.Empty<ScenarioType>(), 0,
            new[] { "park-*", "parked", "lot-speed" }.Concat(Crash).ToArray(),
            Parking: 1, Minutes: 2),

        new("park-parallel", "Parallel parking", "🚗", "parking",
            "The créneau: reverse into a space at the kerb and finish parallel and close to it.",
            "Drive to the marked space on the street and park parallel to the kerb. Hold Space (handbrake) to finish.",
            new[] { "Signal right and stop alongside the car in front of the space.",
                    "Reverse; steer to the kerb when your rear passes its bumper, then the other way.", "Finish parallel, close to the kerb." },
            Array.Empty<ScenarioType>(), 0,
            new[] { "park-*", "parked", "rejoin-signal" }.Concat(Crash).ToArray(),
            Parking: 2, Minutes: 2),
    };

    public static Drill? Get(string? id) => id is null ? null : All.FirstOrDefault(d => d.Id == id);
    public static IEnumerable<Drill> ForLesson(string lesson) => All.Where(d => d.Lesson == lesson);
}

/// <summary>Drill mode: route planning around the concept, staged situations only of its kind, and the end of the drill.</summary>
public sealed partial class Simulation
{
    public Drill? Drill { get; private set; }
    /// <summary>Situations of the drill's kind that have been staged and played out.</summary>
    public int DrillDone { get; private set; }
    public double DrillTimeLimit => (Drill?.Minutes ?? 3) * 120;
    private double _drillEndAt = double.NaN;
    private int _drillExtensions;

    /// <summary>A drill fixes the conditions: daytime (or night), clear or the drill's weather, disciplined traffic.</summary>
    private void ApplyDrillConfig()
    {
        Drill = Drills.Get(Config.Drill);
        if (Drill is null) return;
        Config.Tour = false;
        Config.TimeOfDay = Drill.TimeOfDay;
        Config.Weather = Drill.Weather;
        Config.Parking = Drill.Parking;
        Config.DayNight = false;
        Config.Behaviour = 0;
        Config.Traffic = 1;
        if (Config.Day == 0) Config.Day = 2;          // a Tuesday: ordinary traffic
        if (Config.Season == 0) Config.Season = 2;    // spring: long days
        Config.Lessons = new HashSet<string>();
    }

    private bool DrillAllows(ScenarioType t) => Drill!.Scenarios.Contains(t);

    /// <summary>The drill ran to its end: enough situations played out, or the destination (or the parking space) was reached.</summary>
    public bool DrillCompleted => Drill != null && Finished && Events.Any(e => e.Code is "drill-done" or "arrived");

    /// <summary>Faults that belong to the drill's concept.</summary>
    public IEnumerable<DriveEvent> DrillFocusFaults => Drill is null ? Enumerable.Empty<DriveEvent>()
        : Events.Where(e => e.Severity >= Severity.Minor && Drill.IsFocus(e.Code));

    /// <summary>
    /// 3 stars: completed with no fault on the concept. 2: a minor fault on it, or not every situation came up.
    /// 1: a serious or eliminatory fault on it. 0: the drill was abandoned.
    /// </summary>
    public int DrillStars
    {
        get
        {
            if (Drill is null || !Finished) return 0;
            var f = DrillFocusFaults.ToList();
            if (f.Any(e => e.Severity >= Severity.Serious)) return 1;
            if (f.Count > 0 || !DrillCompleted) return 2;
            return 3;
        }
    }

    private void SetupDrillTrip()
    {
        var d = Drill!;
        switch (d.Place)
        {
            case DrillPlace.Motorway: SetupMotorwayDrill(); break;
            case DrillPlace.Country: SetupCountryDrill(); break;
            case DrillPlace.Mountain: SetupMountainDrill(); break;
            default: SetupTownDrill(); break;
        }
        LegsTotal = Waypoints.Count + 1;
        UpdateNav(initial: true);
    }

    private void SetupTownDrill()
    {
        var d = Drill!;
        bool Usable(Edge e) => e.Zone == Zone.City && e.OneWay == 0 && !e.School && !e.Boulevard
                               && !City.Nodes[e.A].Roundabout && !City.Nodes[e.B].Roundabout;
        var starts = StreetsIn(4, 4, 19, 19, Usable);
        var start = starts[_rng.Next(starts.Count)];
        PlaceOnEdgeStart(start);

        Edge dest;
        if (d.Parking > 0)
        {
            // A short drive to the parking task: a street a few blocks away.
            var mid = Mid(start);
            dest = StreetsIn(1, 1, 22, 22, e => e.Id != start.Id && e.Zone == Zone.City && !City.Nodes[e.A].Roundabout && !City.Nodes[e.B].Roundabout)
                .OrderBy(e => Math.Abs(Vec2.Dist(Mid(e), mid) - 320) + _rng.NextDouble() * 120).First();
            SetDestination(dest);
            var (di, dj) = City.NodeIJ(dest.A);
            SetupParking(dest, di - 4, dj - 4, di + 4, dj + 4);
            return;
        }
        if (d.Scenarios.Contains(ScenarioType.Roundabout) && RouteViaRoundabouts(start)) return;
        dest = ChooseDrillDestination(start.B, start.A, start.Id) ?? start;
        SetDestination(dest);
    }

    /// <summary>Roundabouts are rare in town: the route goes through the nearest ones as stages of the trip.</summary>
    private bool RouteViaRoundabouts(Edge start)
    {
        var from = City.Nodes[start.B].Pos;
        var rings = new List<Node>();
        for (int j = 0; j <= 23; j++)
            for (int i = 0; i <= 23; i++)
                if (City.Nodes[City.NodeId(i, j)] is { Used: true, Roundabout: true, Zone: Zone.City } n) rings.Add(n);
        if (rings.Count == 0) return false;
        // Nearest first, then the nearest to that one: a short tour of two roundabouts.
        var first = rings.Where(n => Vec2.Dist(n.Pos, from) > 200).OrderBy(n => Vec2.Dist(n.Pos, from)).FirstOrDefault() ?? rings[0];
        Waypoints.Add(first.Id);
        var second = rings.Where(n => n.Id != first.Id).OrderBy(n => Vec2.Dist(n.Pos, first.Pos)).FirstOrDefault();
        if (second != null && Drill!.Reps > 1) Waypoints.Add(second.Id);
        var last = City.Nodes[Waypoints[^1]];
        var dest = StreetsIn(0, 0, 23, 23, e => e.Zone == Zone.City && !City.Nodes[e.A].Roundabout && !City.Nodes[e.B].Roundabout)
            .Where(e => Vec2.Dist(Mid(e), last.Pos) is > 220 and < 500)
            .OrderBy(_ => _rng.Next()).FirstOrDefault();
        if (dest == null) { Waypoints.Clear(); return false; }
        SetDestination(dest);
        return true;
    }

    private void SetupMotorwayDrill()
    {
        bool Usable(Edge e) => e.Zone == Zone.City && e.OneWay == 0 && !e.School && !e.Boulevard
                               && !City.Nodes[e.A].Roundabout && !City.Nodes[e.B].Roundabout;
        // The north of the big city, near the A1 that leaves it eastwards; the drill ends in the next city.
        var starts = StreetsIn(14, 3, 19, 7, Usable);
        if (starts.Count == 0) starts = StreetsIn(5, 2, 19, 7, Usable);
        PlaceOnEdgeStart(starts[_rng.Next(starts.Count)]);
        Waypoints.Add(City.NodeId(28, 12));
        var target = City.Nodes[City.NodeId(40, 8)].Pos;
        var dest = StreetsIn(37, 5, 43, 11, e => e.Zone == Zone.City && !City.Nodes[e.A].Roundabout && !City.Nodes[e.B].Roundabout)
            .OrderBy(e => Vec2.Dist(Mid(e), target)).FirstOrDefault();
        SetDestination(dest ?? City.Edges[City.Nodes[City.NodeId(40, 8)].Edges[0]]);
    }

    private void SetupCountryDrill()
    {
        // From the edge of the eastern city across the farmland, to the foot of the mountain.
        int a = City.NodeId(36, 13), b = City.NodeId(36, 23);
        var route = City.Route(a, -1, new[] { b }) ?? new List<int> { a, b };
        int k = 0;
        for (int i = 0; i + 1 < route.Count; i++)
            if (City.EdgeBetween(route[i], route[i + 1]) is { Zone: Zone.Rural } && !City.Nodes[route[i]].Roundabout) { k = i; break; }
        var path = Path.Build(City, route.Skip(k).Take(4).ToList());
        var (p, dir) = path.Sample(Math.Min(12, path.Length * 0.3));
        Player.Pos = p; Player.Angle = dir.Angle; Player.Speed = 0;

        SetDestination(City.EdgeBetween(route[^2], route[^1])!);
    }

    /// <summary>A few hundred metres before the single-lane section nearest the mountain village; the drill ends just after it.</summary>
    private void SetupMountainDrill()
    {
        var village = City.Nodes[City.NodeId(36, 36)].Pos;
        var narrow = StreetsIn(12, 20, 40, 42, e => e.HasNarrow && e.Zone == Zone.Mountain)
            .OrderBy(e => Vec2.Dist(Mid(e), village)).FirstOrDefault();
        if (narrow == null) { SetupCountryDrill(); return; }
        // Approach from a random side, three roads back.
        bool fromA = _rng.Next(2) == 0;
        int near = fromA ? narrow.A : narrow.B, far = narrow.Other(near);
        var back = new List<int> { near };
        int prev = far, cur = near;
        for (int step = 0; step < 3; step++)
        {
            var options = City.Nodes[cur].Edges.Select(id => City.Edges[id]).Where(e => e.Id != narrow.Id)
                .Select(e => e.Other(cur)).Where(m => m != prev && !back.Contains(m)).ToList();
            if (options.Count == 0) break;
            int nx = options[_rng.Next(options.Count)];
            back.Add(nx); prev = cur; cur = nx;
        }
        back.Reverse();
        back.Add(far);
        var path = Path.Build(City, back.Take(3).ToList());
        var (p, dir) = path.Sample(Math.Min(10, path.Length * 0.2));
        Player.Pos = p; Player.Angle = dir.Angle; Player.Speed = 0;
        Waypoints.Add(near);
        Waypoints.Add(far);
        var after = City.Nodes[far].Edges.Select(id => City.Edges[id]).FirstOrDefault(e => e.Id != narrow.Id && e.Allows(far)) ?? narrow;
        SetDestination(after);
    }

    private Vec2 Mid(Edge e) => (City.Nodes[e.A].Pos + City.Nodes[e.B].Pos) * 0.5;

    /// <summary>Player in the A→B lane, a little after A.</summary>
    private void PlaceOnEdgeStart(Edge start)
    {
        var a = City.Nodes[start.A];
        Player.Pos = a.Pos + start.Dir * (a.Box + 12) + start.Dir.Right * start.LaneOffsetFor;
        Player.Angle = start.Dir.Angle;
        Player.Speed = 0;
    }

    private void SetDestination(Edge dest)
    {
        DestEdge = dest.Id;
        var dir = dest.OneWay == -1 ? -dest.Dir : dest.Dir;
        DestPoint = Mid(dest) + dir.Right * dest.LaneOffsetFor;
        _destEntry = -1;
    }

    /// <summary>
    /// A destination 1 – 2 km away whose route passes as many places for the drill's situations as possible
    /// (unmarked junctions for priority to the right, zebra crossings for pedestrians…).
    /// </summary>
    private Edge? ChooseDrillDestination(int from, int cameFrom, int excludeEdge)
    {
        var here = City.Nodes[from].Pos;
        bool DestOk(Edge e) => e.Id != excludeEdge && e.Zone == Zone.City && !City.Nodes[e.A].Roundabout && !City.Nodes[e.B].Roundabout;
        var (fi, fj) = City.NodeIJ(from);
        var pool = StreetsIn(fi - 14, fj - 14, fi + 14, fj + 14, DestOk)
            .Where(e => Vec2.Dist(Mid(e), here) is > 500 and < 1300)
            .OrderBy(_ => _rng.Next()).Take(24).ToList();
        Edge? best = null; double bestScore = double.MinValue;
        int want = Math.Max(2, Drill!.Reps * 2 + 1);
        foreach (var e in pool)
        {
            var goals = new List<int>();
            if (e.Allows(e.A)) goals.Add(e.A);
            if (e.Allows(e.B)) goals.Add(e.B);
            var r = City.Route(from, cameFrom, goals, 20000);
            if (r == null || r.Count < 4) continue;
            double len = 0, features = 0;
            int prev = cameFrom;
            for (int i = 0; i < r.Count; i++)
            {
                if (i > 0) len += Vec2.Dist(City.Nodes[r[i - 1]].Pos, City.Nodes[r[i]].Pos);
                int next = i + 1 < r.Count ? r[i + 1] : e.Other(r[i]);
                if (prev >= 0) features += Drill.Scenarios.Length == 0 ? 0 : Drill.Scenarios.Max(t => DrillFeature(t, prev, r[i], next));
                prev = r[i];
            }
            double score = Math.Min(features, want) * 1000 - Math.Abs(len - 1300);
            if (score > bestScore) { bestScore = score; best = e; }
        }
        return best;
    }

    /// <summary>How well a node of the route (entered from prev, left towards next) suits one kind of situation.</summary>
    private double DrillFeature(ScenarioType t, int prev, int node, int next)
    {
        var n = City.Nodes[node];
        var dirIn = (n.Pos - City.Nodes[prev].Pos).Normalized;
        var eIn = City.EdgeBetween(prev, node);
        var eOut = next >= 0 ? City.EdgeBetween(node, next) : null;
        bool junction = n.Degree >= 3 && !n.Roundabout;
        ApproachControl Ctrl() => City.ControlFor(n, dirIn);
        return t switch
        {
            ScenarioType.PriorityRight or ScenarioType.FromLeft => junction && Ctrl() == ApproachControl.PriorityRight ? 1 : 0,
            ScenarioType.CrossStop => junction && Ctrl() == ApproachControl.Stop ? 1 : 0,
            ScenarioType.CrossYield => junction && Ctrl() == ApproachControl.Yield ? 1 : 0,
            ScenarioType.MinorWaits => junction && Ctrl() == ApproachControl.Major ? 1 : 0,
            ScenarioType.LightCross or ScenarioType.RedRunner => junction && Ctrl() == ApproachControl.Light ? 1 : 0,
            ScenarioType.Roundabout => n.Roundabout ? 1.5 : 0,
            ScenarioType.Pedestrian => (eIn?.HasCrosswalk == true ? 1 : 0) + (eOut?.HasCrosswalk == true ? 0.5 : 0),
            ScenarioType.ObstacleMine or ScenarioType.ObstacleTheirs =>
                eOut is { OneWay: 0, Lanes: < 2, School: false, Zone: Zone.City, HasNarrow: false } && !n.Roundabout ? 0.8 : 0,
            ScenarioType.LeadBrake => junction ? 0.5 : 0,
            ScenarioType.Jaywalker => eIn is { Zone: Zone.City, Lanes: < 2 } ? 0.5 : 0,
            ScenarioType.Emergency => eIn is { OneWay: 0 } ? 0.4 : 0,
            ScenarioType.CutIn => eIn is { Lanes: >= 2 } ? 1 : 0,
            _ => 0,
        };
    }

    /// <summary>A staged situation of the drill's kind has played out.</summary>
    private void OnScenarioDone(ActiveScenario sc)
    {
        if (Drill is null || !DrillAllows(sc.Type)) return;
        DrillDone++;
        _cooldownUntil = Time + 2.5;
    }

    /// <summary>Ends the drill when enough situations have played out (or time runs out), and keeps the route long enough.</summary>
    private void CheckDrill()
    {
        if (Drill is null || Finished) return;
        if (Drill.Reps > 0 && DrillDone >= Drill.Reps && double.IsNaN(_drillEndAt))
        {
            _drillEndAt = Time + 3;     // let the last remarks come in
        }
        if (!double.IsNaN(_drillEndAt) && Time >= _drillEndAt)
        {
            Finished = true;
            AddEvent(new DriveEvent(Time, Severity.Info, "drill-done", "Drill complete",
                $"{DrillDone} situation{(DrillDone == 1 ? "" : "s")} practised in {TimeSpan.FromSeconds(Time):m\\:ss}.", Drill.Lesson));
            return;
        }
        if (Time > DrillTimeLimit)
        {
            Finished = true;
            AddEvent(new DriveEvent(Time, Severity.Info, "drill-timeout", "Time is up",
                Drill.Reps > 0 ? $"{DrillDone} of {Drill.Reps} situations came up before the time ran out." : "The drill ran out of time.", Drill.Lesson));
            return;
        }
        // Situations still to come but the destination is near: carry on to a new one.
        if (Drill.Reps > 0 && Drill.Place == DrillPlace.Town && ParkTask == ParkKind.None && _drillExtensions < 6
            && Nav.Edge >= 0 && Nav.InNode < 0 && Route.Count > 0 && RemainingDistance < 160)
        {
            var next = ChooseDrillDestination(Nav.Toward, Nav.From, DestEdge);
            if (next != null)
            {
                _drillExtensions++;
                SetDestination(next);
                _routeKeyEdge = -2;
                RecomputeRoute();
                AddEvent(new DriveEvent(Time, Severity.Info, "drill-extend", "Keep going",
                    "The examiner has given you a new destination: follow the guidance.", Drill.Lesson));
            }
        }
    }
}
