namespace ElDriving.Sim;

public enum DrillPlace { Town, Motorway, Country, Mountain }

/// <summary>
/// A short drive that practises one concept: it runs on a small closed course of its own (see <see cref="Course"/>), the examiner stages only that kind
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
            "A few town streets at night. Pedestrians will cross where you may not see them coming.",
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
            "Take the slip road onto the motorway, then leave it at the next exit.",
            new[] { "On the slip road: accelerate, signal left, mirror and blind spot, then merge.",
                    "Keep to the right-hand lane except to overtake.", "Signal right before the exit; slow down on the exit lane." },
            new[] { ScenarioType.CutIn, ScenarioType.SlowVehicle }, 0,
            new[] { "merge-speed", "merge-yield", "keep-right", "undertake", "too-slow", "speeding", "exit-lane", "lane-signal",
                    "blind-spot", "motorway-stop", "emergency-lane", "motorway-uturn", "cut-in", "cut-in-calm", "being-overtaken", "overtake" }
                .Concat(Crash).ToArray(),
            Place: DrillPlace.Motorway, Minutes: 6),

        new("breakdown", "Breaking down", "⚠️", "emergency",
            "When the engine dies: hazard lights at once, coast out of the traffic, set the warning triangle well behind, and rejoin safely once it runs again.",
            "A loop of country road. Somewhere along it the engine will cut out.",
            new[] { "Hazard lights on (K) the moment it happens.", "Use the momentum to coast in to the right, away from a bend, a crest or a bridge.",
                    "Set the warning triangle (I) at least 30 m behind; pick it up (I) before driving on.", "Hazards off, signal, look, then rejoin." },
            new[] { ScenarioType.Breakdown }, 1,
            new[] { "breakdown*", "no-hazard", "hazard", "hazard-moving", "triangle*", "no-triangle", "stop-lane", "stop-danger", "rejoin-signal", "blind-spot" }.Concat(Crash).ToArray(),
            Place: DrillPlace.Country, Minutes: 4),

        new("hill-start", "Hill starts", "📈", "basics",
            "Stopping on a slope and moving off again without rolling back or stalling: the hold on the brake, the biting point, the smooth release.",
            "Town streets on a hillside. Three times, the examiner asks you to pull in on the slope and move off again up the hill.",
            new[] { "Stop at the kerb when asked and hold the car on the foot brake.", "Clutch: find the biting point with a little throttle first.",
                    "Release the brake only as the car starts to pull; never let it roll back." },
            Array.Empty<ScenarioType>(), 3,
            new[] { "hill-start", "rollback", "stalled", "stop", "stop-line", "moving-off", "harsh-brake" }.Concat(Crash).ToArray(),
            Minutes: 3),

        new("reverse-corner", "Reversing round a corner", "↩️", "parking",
            "The classic exam manoeuvre: stop past a side road on the right and reverse into it, slowly, close to the kerb, looking all round.",
            "Quiet town streets. The examiner will ask you to reverse into a side road on your right, twice.",
            new[] { "Stop close to the kerb about two car lengths past the side road.", "Look all round, then reverse at walking pace.",
                    "Start turning as the rear wheels reach the corner; keep about 30 cm from the kerb.", "Straighten up and stop well into the side road." },
            Array.Empty<ScenarioType>(), 2,
            new[] { "reverse-corner", "reverse-look", "reverse-speed", "reverse-kerb", "reverse-wide", "reverse-angle", "sidewalk" }.Concat(Crash).ToArray(),
            Minutes: 5),

        new("country", "Herds and tractors", "🐑", "country",
            "On country roads, animals and slow vehicles share the road: slow down early, give them room and overtake only where you can see.",
            "A loop of country road across the farmland, with a herd crossing and a slow vehicle ahead.",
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

/// <summary>Drill mode: the lap of the closed course, staged situations only of its kind, and the end of the drill.</summary>
public sealed partial class Simulation
{
    public Drill? Drill { get; private set; }
    /// <summary>Situations of the drill's kind that have been staged and played out.</summary>
    public int DrillDone { get; private set; }
    public double DrillTimeLimit => (Drill?.Minutes ?? 3) * 120;
    private double _drillEndAt = double.NaN;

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

    private int _lapNext;
    /// <summary>Nodes of the lap kept ahead of the player as the route.</summary>
    private const int LapAhead = 4;

    /// <summary>The drill goes round its course until it is over, rather than to a destination.</summary>
    public bool OnCircuit { get; private set; }

    private int LapNode(int k)
    {
        var lap = City.Course!.Lap;
        var (i, j) = lap[k % lap.Length];
        return City.NodeId(i, j);
    }

    /// <summary>Puts the player on the drill's closed course: round the lap, to the parking space, or along the motorway.</summary>
    private void SetupDrillTrip()
    {
        var c = City.Course!;
        if (Drill!.Parking > 0)
        {
            PlaceOnRoad(City.NodeId(2, 2), City.NodeId(3, 2));
            SetDestination(City.EdgeBetween(City.NodeId(3, 4), City.NodeId(4, 4))!);
            SetupParking(City.Edges[DestEdge], c.I0, c.J0, c.I1, c.J1);
        }
        else if (Drill.Place == DrillPlace.Motorway)
        {
            PlaceOnRoad(City.NodeId(c.I0, c.J1), City.NodeId(c.I0, c.J1 - 1));
            SetDestination(City.EdgeBetween(City.NodeId(c.I1, c.J0), City.NodeId(c.I1, c.J0 + 1))!);
        }
        else
        {
            OnCircuit = true;
            PlaceOnRoad(LapNode(c.Lap.Length - 1), LapNode(0));
            FillLap();
        }
        UpdateNav(initial: true);
    }

    /// <summary>Keeps the next few nodes of the lap as waypoints, and the road after them as a destination that is never reached.</summary>
    private void FillLap()
    {
        while (Waypoints.Count < LapAhead) Waypoints.Add(LapNode(_lapNext++));
        SetDestination(City.EdgeBetween(Waypoints[^1], LapNode(_lapNext))!);
    }

    private void AdvanceLap(int node)
    {
        if (Waypoints[0] != node) return;
        Waypoints.RemoveAt(0);
        _routeKeyEdge = -2;   // on leaving the junction the lap is topped up and the route recomputed, together
    }

    private Vec2 Mid(Edge e) => (City.Nodes[e.A].Pos + City.Nodes[e.B].Pos) * 0.5;

    /// <summary>Player in the right-hand lane from one node towards the next, a little after the first.</summary>
    private void PlaceOnRoad(int from, int to)
    {
        var a = City.Nodes[from];
        var dir = (City.Nodes[to].Pos - a.Pos).Normalized;
        Player.Pos = a.Pos + dir * (a.Box + 8) + dir.Right * City.EdgeBetween(from, to)!.LaneOffsetFor;
        Player.Angle = dir.Angle;
        Player.Speed = 0;
    }

    private void SetDestination(Edge dest)
    {
        DestEdge = dest.Id;
        var dir = dest.OneWay == -1 ? -dest.Dir : dest.Dir;
        DestPoint = Mid(dest) + dir.Right * dest.LaneOffsetFor;
        _destEntry = -1;
    }

    /// <summary>A staged situation of the drill's kind has played out.</summary>
    private void OnScenarioDone(ActiveScenario sc)
    {
        if (Drill is null || !DrillAllows(sc.Type)) return;
        DrillDone++;
        _cooldownUntil = Time + 2.5;
        if (sc.Main != null) _retired.Add(sc.Main);
        if (sc.Obstacle != null) _retired.Add(sc.Obstacle);
        if (sc.Obstacle2 != null) _retired.Add(sc.Obstacle2);
    }

    private readonly List<Vehicle> _retired = new();

    /// <summary>On a short lap the actors of a past situation would be met again: they leave once out of the way.</summary>
    private void RetireActors() => _retired.RemoveAll(v =>
    {
        var d = v.Pos - Player.Pos;
        bool behind = Vec2.Dot(d, Player.Heading) < -10;
        if (!v.Done && d.Length < (behind ? 45 : 100)) return false;
        v.Done = true;
        return true;
    });

    /// <summary>Ends the drill when enough situations have played out (or time runs out).</summary>
    private void CheckDrill()
    {
        if (Drill is null || Finished) return;
        RetireActors();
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
    }
}
