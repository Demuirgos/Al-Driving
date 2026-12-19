namespace ElDriving.Sim;

/// <summary>
/// The staging of the guided drive: finds a place in the city that fits each situation, puts the other road users there
/// on cue, and tells the autopilot how to carry out each answer (0 right, 1 and 2 wrong; see <see cref="Situations"/>).
/// </summary>
public sealed partial class Simulation
{
    // ------------------------------------------------------------------ finding a place

    /// <summary>An approach to a node: from P towards N, in direction D.</summary>
    private readonly record struct Spot(int P, int N, Vec2 D);

    /// <summary>Every legal approach whose node is in the given part of the grid.</summary>
    private IEnumerable<Spot> SpotsIn(int i0, int j0, int i1, int j1)
    {
        for (int j = j0; j <= j1; j++)
            for (int i = i0; i <= i1; i++)
                foreach (int id in City.NodeAt(i, j).Edges)
                {
                    int n = City.NodeId(i, j), p = City.Edges[id].Other(n);
                    if (City.Edges[id].Allows(p)) yield return new Spot(p, n, Dir(p, n));
                }
    }

    private IEnumerable<Spot> TownSpots() => SpotsIn(2, 2, 21, 21).Where(s => Plain(s.P, s.N));
    private IEnumerable<Spot> WorldSpots() => SpotsIn(-3, -3, 47, 43);

    private Vec2 Dir(int from, int to) => (City.Nodes[to].Pos - City.Nodes[from].Pos).Normalized;
    private Edge EdgeOf(int a, int b) => City.EdgeBetween(a, b)!;
    private double BoxOf(int n) => City.Nodes[n].Box;

    /// <summary>An ordinary two-way town street.</summary>
    private bool Plain(int a, int b) => EdgeOf(a, b) is { Zone: Zone.City, OneWay: 0, Lanes: 1, School: false, Slip: false, Works: false, Structure: Structure.None } && !City.Nodes[a].Roundabout && !City.Nodes[a].Crossing && !City.Nodes[b].Crossing;

    /// <summary>The neighbour of n in direction d (-1: none). Leaving n for it must be allowed, unless <paramref name="any"/>.</summary>
    private int Exit(int n, Vec2 d, bool any = false)
    {
        foreach (int id in City.Nodes[n].Edges)
        {
            var e = City.Edges[id];
            int m = e.Other(n);
            if (Vec2.Dot(Dir(n, m), d) > 0.9 && (any || e.Allows(n))) return m;
        }
        return -1;
    }

    /// <summary>The neighbour of n in direction d from which one can drive to n (-1: none).</summary>
    private int Source(int n, Vec2 d)
    {
        int m = Exit(n, d, any: true);
        return m >= 0 && EdgeOf(m, n).Allows(m) ? m : -1;
    }

    private ApproachControl Control(int from, int n) => City.ControlFor(City.Nodes[n], Dir(from, n));

    /// <summary>Can we drive through n, coming from that node, without giving way to anyone?</summary>
    private bool Flows(int from, int n) => !City.Nodes[n].Roundabout && Control(from, n) is ApproachControl.Major or ApproachControl.Free;

    /// <summary>One of the places nearest to where the drive is now (or to the heart of the city).</summary>
    private T Choose<T>(IEnumerable<T> places, Func<T, int> node, string what)
    {
        var at = Config.Near ?? City.NodePos(11, 11);
        var near = places.OrderBy(p => Vec2.Dist(City.Nodes[node(p)].Pos, at)).Take(5).ToList();
        if (near.Count == 0) throw new InvalidOperationException($"No place for {what} in city {City.Seed}");
        return near[_rng.Next(near.Count)];
    }

    /// <summary>The road before p, if we can come along it and flow through p.</summary>
    private int RunUp(int p, Vec2 d)
    {
        int q = Source(p, -d);
        return q >= 0 && Flows(q, p) && EdgeOf(q, p) is { School: false } ? q : -1;
    }

    /// <summary>Straight runs of <paramref name="count"/> edges, all of the wanted kind, with nothing to give way to in between.</summary>
    /// <summary>A toll plaza (or the block before one) within the next few blocks straight on from node n in direction d.</summary>
    private bool TollAfter(int n, Vec2 d)
    {
        int a = n;
        for (int k = 0; k < 4 && Exit(a, d) is >= 0 and var b; k++, a = b)
            if (EdgeOf(a, b) is { Toll: true } or { NearToll: true }) return true;
        return false;
    }

    private IEnumerable<List<int>> Runs(int count, Func<Edge, bool> edge, bool noJunctions = true)
    {
        foreach (var s in WorldSpots())
        {
            if (!edge(EdgeOf(s.P, s.N))) continue;
            var nodes = new List<int> { s.P, s.N };
            while (nodes.Count <= count)
            {
                int a = nodes[^2], b = nodes[^1], c = Exit(b, s.D);
                if (c < 0 || !edge(EdgeOf(b, c)) || !Flows(a, b) || noJunctions && City.Nodes[b].Degree > 2) break;
                nodes.Add(c);
            }
            if (nodes.Count == count + 1) yield return nodes;
        }
    }

    private static bool OpenRoad(Edge e) => e is { Zone: Zone.Rural, Slip: false, SpeedLimit: >= 80, OneWay: 0, Lanes: 1 } && !e.HasNarrow;

    // ------------------------------------------------------------------ setting the scene

    /// <summary>The path along these nodes and a few more, so that there is always road ahead.</summary>
    private Path PathAlong(List<int> nodes, int more = 3)
    {
        var all = new List<int>(nodes);
        for (int k = 0; k < more; k++)
        {
            int on = Exit(all[^1], Dir(all[^2], all[^1]));
            if (on < 0) on = City.RandomWalk(_rng, all[^1], all[^2], 1).Skip(1).FirstOrDefault(-1);
            if (on < 0) break;
            all.Add(on);
        }
        return Path.Build(City, all);
    }

    /// <summary>Near the end of a straight run, before whatever comes after it.</summary>
    private static double EndOf(Path p, List<int> run) => StopAtNode(p, run[^1]).BoxS - 25;

    private static PathStop StopAtNode(Path p, int node) => p.Stops.First(s => s.Node == node);

    /// <summary>The distance along the path of the point nearest to <paramref name="at"/>.</summary>
    private static double Along(Path p, Vec2 at)
    {
        double best = 0, bd = double.MaxValue;
        for (double s = 0; s <= p.Length; s += 0.5)
        {
            double d = Vec2.Dist(p.Sample(s).pos, at);
            if (d < bd) { bd = d; best = s; }
        }
        return best;
    }

    /// <summary>A car along these nodes, driven by the traffic's own rules.</summary>
    private Vehicle Actor(List<int> nodes, double s, double speed, VehicleKind kind = VehicleKind.Car, double cruise = 11)
    {
        var v = AddVehicle(PathAlong(nodes), s, kind, _rng.Next(8), cruise, scenario: true);
        v.Speed = speed;
        v.Place();
        return v;
    }

    /// <summary>A junction reached along the street p → n, left for <paramref name="exit"/>. The question comes with the bumper <paramref name="before"/> metres from the box.</summary>
    private (Stage st, PathStop stop, double enter) Junction(Spot s, int exit, double before = 17, double speed = 9)
    {
        int q = RunUp(s.P, s.D);
        var nodes = q >= 0 ? new List<int> { q, s.P, s.N, exit } : new List<int> { s.P, s.N, exit };
        var path = PathAlong(nodes);
        var stop = StopAtNode(path, s.N);
        double enter = q >= 0 ? StopAtNode(path, s.P).ExitS + 3 : 2;
        var st = new Stage
        {
            Path = path, Speed = speed, StartS = q >= 0 ? StopAtNode(path, s.P).BoxS - 26 : 2,
            DecideS = stop.BoxS - before, EndS = stop.ExitS + 12
        };
        Plan.SpeedCap = 10.5;
        return (st, stop, enter);
    }

    /// <summary>A car that meets us at the junction, from that neighbour and straight on (or wherever it can go).</summary>
    private void CrossingCar(Stage st, double enter, int source, int n, double lead = 0, bool runsRed = false)
    {
        int on = Exit(n, Dir(source, n));
        Vehicle? car = null;
        st.Mark = () => car;
        st.Cues.Add((enter, () =>
        {
            car = Actor(on >= 0 ? [source, n, on] : [source, n], 0, 9);
            car.RendezvousNode = n;
            car.RendezvousLead = lead;
            if (runsRed) { car.ForceRunRedNode = n; car.Cruise = 14; car.Habits |= Habit.NoSignal; }
        }));
    }

    /// <summary>Sets the light for traffic in direction d: green or amber, for this long already.</summary>
    private void SetLight(int n, Vec2 d, LightColor color, double since)
    {
        double t = (City.Along(City.Nodes[n], d) ? 0 : 13.5) + (color == LightColor.Amber ? 9 : 0) + since;
        City.Nodes[n].LightOffset = ((t - Time) % City.LightCycle + City.LightCycle) % City.LightCycle;
    }

    private Pedestrian Walker(Vec2 from, Vec2 to, double pace, bool zebra = false, bool child = false, bool jay = false)
    {
        var p = new Pedestrian
        {
            Id = NewId(), Edge = -1, From = from, To = to, Pos = from, Scenario = true, OnCrosswalk = zebra, Jaywalk = jay, Child = child,
            Color = _rng.Next(6), Outfit = _rng.Next(6), Heading = (to - from).Normalized, Pace = pace, BasePace = pace, TriggerDistance = 0, Timer = -99
        };
        Pedestrians.Add(p);
        return p;
    }

    // What the autopilot can be told, as short phrases for the answers below.

    private PilotPlan NewPlan(Action<PilotPlan>? set = null)
    {
        Plan = new PilotPlan();
        set?.Invoke(Plan);
        return Plan;
    }

    private Action Drive(Action<PilotPlan>? set = null) => () => NewPlan(set);

    /// <summary>Straight in without giving way to anyone.</summary>
    private Action Barge(double speed, bool horn = false) => Drive(p =>
    {
        p.IgnorePriority = p.IgnoreTraffic = p.IgnorePeople = true;
        p.SpeedSet = speed;
        if (horn) p.HornUntil = Time + 0.7;
    });

    private Action BrakeNow(double hard) => Drive(p => { p.BrakeNow = hard; p.IgnoreSiren = true; });

    /// <summary>How far ahead of our car another one is, m (centre to centre).</summary>
    private double Ahead(IRoadUser u) => Vec2.Dot(u.Pos - Player.Pos, Player.Heading);

    // ------------------------------------------------------------------ the situations

    private Stage BuildStage(string id)
    {
        Plan = new PilotPlan();
        return id switch
        {
            "moving-off" => MovingOff(),
            "priority-right" => PriorityRight(),
            "from-left" => FromLeft(),
            "stop-sign" => StopSign(),
            "yield-sign" => YieldSign(),
            "main-road" => MainRoad(),
            "left-turn" => LeftTurn(),
            "roundabout" => RoundaboutEntry(),
            "amber-far" => Amber(near: false),
            "amber-near" => Amber(near: true),
            "blocked-exit" => BlockedExit(),
            "red-runner" => RedRunner(),
            "no-entry" => NoEntry(),
            "town-entry" => TownEntry(),
            "zebra" => Zebra(),
            "hidden-zebra" => HiddenZebra(),
            "turn-pedestrian" => TurnPedestrian(),
            "child" => ChildRunsOut(),
            "school" => SchoolZone(),
            "herd" => Herd(),
            "obstacle-mine" => Obstacle(mine: true),
            "obstacle-theirs" => Obstacle(mine: false),
            "ambulance" => AmbulanceBehind(),
            "scooter" => PassScooter(),
            "being-overtaken" => BeingOvertaken(),
            "solid-line" => SolidLine(),
            "accident" => Accident(),
            "following" => Following(),
            "night" => NightStreet(),
            "rain" => BadWeather(speed: 25, calm: 19, brake: 8, maxKmh: 80),
            "fog" => BadWeather(speed: 20, calm: 12, brake: 4.5, maxKmh: 65),
            "bend" => SharpBend(),
            "narrow-down" => Narrow(uphill: false),
            "narrow-up" => Narrow(uphill: true),
            "motorway-join" => MotorwayJoin(),
            "motorway-lorry" => MotorwayLorry(),
            "tram" => TramFromLeft(),
            "police-stop" => PoliceStop(),
            "police-go" => PoliceGo(),
            "level-crossing" => LevelCrossing(),
            "parallel-park" => ParallelPark(),
            "park-corner" => ParkCorner(),
            "checkpoint" => Checkpoint(question: false),
            "documents" or "alcohol" or "penalties" => Checkpoint(question: true),
            "phone" => Talk(),
            _ => throw new ArgumentOutOfRangeException(nameof(id), id, "Unknown situation")
        };
    }

    // ---- priorities

    private Stage MovingOff()
    {
        const double at = 40, lateral = 1.6;
        bool KerbFree(Spot s)
        {
            var e = EdgeOf(s.P, s.N);
            var spot = City.Nodes[s.P].Pos + s.D * (at + BoxOf(s.P)) + s.D.Right * e.ParkLat;
            return !(e.HasCrosswalk && Vec2.Dist(City.Nodes[e.A].Pos + e.Dir * e.CrosswalkS, spot) < 14)
                && !City.ParkedNear(spot, 16).Any(c => Math.Abs(Vec2.Dot(c.Pos - spot, s.D.Right)) < 2 && Vec2.Dot(c.Pos - spot, s.D) is > -9 and < 14);
        }
        // Parked cars are known only for the part of the city that is built, so look around one place at a time.
        Spot? found = null;
        foreach (var s in TownSpots().Where(s => Flows(s.P, s.N) && Exit(s.N, s.D) >= 0).OrderBy(s => Vec2.Dist(City.Nodes[s.N].Pos, Config.Near ?? City.NodePos(11, 11))).Take(60))
        {
            City.UpdateStreaming(City.Nodes[s.N].Pos);
            if (KerbFree(s)) { found = s; break; }
        }
        var spot = found ?? throw new InvalidOperationException("No free kerb");
        var path = PathAlong([spot.P, spot.N, Exit(spot.N, spot.D)]);
        var st = new Stage { Path = path, StartS = at, Speed = 0, StartLateral = lateral, EndS = at + 24, DecideWhen = () => Time > 1, TimeLimit = 25 };
        Player.Belt = false;
        _beltChecked = _movedOff = false;
        _kerbStopped = true;
        Plan.HoldUntil = double.PositiveInfinity;
        Plan.Lateral = lateral;

        var car = AddVehicle(Path.Build(City, path.NodeSeq), 4, VehicleKind.Car, _rng.Next(8), 8, scenario: true);
        car.Speed = 7;
        car.Lateral = car.LateralTarget = -0.9;   // gives the parked cars some room
        car.Place();
        st.Mark = () => car;

        bool away = false;
        void Go()
        {
            Plan.HoldUntil = -1;
            Plan.Lateral = 0;
            Plan.SpeedCap = 6;
        }
        st.Do[0] = () =>
        {
            Player.Belt = true;
            NewPlan(p => { p.HoldUntil = double.PositiveInfinity; p.Lateral = lateral; p.Signal = -1; p.SignalUntil = double.PositiveInfinity; });
        };
        st.Do[1] = () =>
        {
            Player.Belt = true;
            NewPlan(p => { p.IgnoreTraffic = true; p.Signal = -1; p.SignalUntil = double.PositiveInfinity; });
            Go();
        };
        st.Do[2] = () => { NewPlan(p => p.IgnoreTraffic = true); Go(); Plan.SpeedCap = 9; };
        st.Each = () =>
        {
            double f = Ahead(car);
            if (_script == 0 && !away && f > 9) { away = true; Go(); }
            // Out in front of the car that was coming.
            if (GuidedPhase == GuidedPhase.Driving && Player.U > 1.2 && f is < -2 and > -18 && car.Speed > 1)
                Fault("rejoin-yield", Severity.Serious, "Pulled out in front of a car",
                    "Whoever leaves the kerb gives way to the traffic already on the road. Let the car go by first.", "observation", 60);
        };
        return st;
    }

    private Stage PriorityRight()
    {
        var s = Choose(TownSpots().Where(s => Control(s.P, s.N) == ApproachControl.PriorityRight && Exit(s.N, s.D) >= 0
            && Source(s.N, s.D.Right) >= 0 && Exit(s.N, -s.D.Right) >= 0), s => s.N, "a car from the right");
        var (st, _, enter) = Junction(s, Exit(s.N, s.D));
        CrossingCar(st, enter, Source(s.N, s.D.Right), s.N);
        st.Do[0] = Drive();
        st.Do[1] = Barge(9);
        st.Do[2] = Barge(9, horn: true);
        return st;
    }

    private Stage FromLeft()
    {
        var s = Choose(TownSpots().Where(s => Control(s.P, s.N) == ApproachControl.PriorityRight && Exit(s.N, s.D) >= 0
            && Source(s.N, -s.D.Right) >= 0), s => s.N, "a car from the left");
        var (st, stop, enter) = Junction(s, Exit(s.N, s.D));
        CrossingCar(st, enter, Source(s.N, -s.D.Right), s.N);
        st.NoStopBefore = st.NoRushBefore = stop.BoxS;
        st.Do[0] = Drive();
        st.Do[1] = Drive(p => p.StopAt = stop.StopS - 0.4);
        st.Do[2] = Barge(15);
        return st;
    }

    private Stage StopSign()
    {
        var s = Choose(TownSpots().Where(s => Control(s.P, s.N) == ApproachControl.Stop && Exit(s.N, s.D) >= 0), s => s.N, "a STOP sign");
        var (st, stop, _) = Junction(s, Exit(s.N, s.D));
        st.Do[0] = Drive();
        st.Do[1] = Drive(p => { p.IgnorePriority = true; p.SpeedCap = 2.6; });
        st.Do[2] = Drive(p => { p.IgnorePriority = true; p.SpeedCap = 6; p.StopAt = stop.BoxS + 1.8; });
        bool stopped = false;
        st.Each = () =>
        {
            double front = _pilot!.S + Player.Length / 2;
            if (GuidedPhase != GuidedPhase.Driving || Player.U > 0.3) return;
            if (front < stop.BoxS + 0.5) stopped = true;
            else if (!stopped && front < stop.BoxS + 6)
                Fault("guided-stop-line", Severity.Serious, "Stopped beyond the line",
                    "Stop at the line first, with the front of the car before it. Then edge forward if you cannot see.", "signs", 60);
        };
        return st;
    }

    private Stage YieldSign()
    {
        var s = Choose(TownSpots().Where(s => Control(s.P, s.N) == ApproachControl.Yield && !City.Nodes[s.N].Roundabout && Exit(s.N, s.D) >= 0
            && Source(s.N, -s.D.Right) >= 0 && Exit(s.N, s.D.Right) >= 0), s => s.N, "a give-way sign");
        var (st, stop, enter) = Junction(s, Exit(s.N, s.D));
        CrossingCar(st, enter, Source(s.N, -s.D.Right), s.N, lead: 0.7);
        st.NoRushBefore = stop.BoxS + 2;
        st.Do[0] = Drive();
        st.Do[1] = Barge(10);
        st.Do[2] = Barge(14);
        return st;
    }

    private Stage MainRoad()
    {
        var s = Choose(TownSpots().Where(s => Control(s.P, s.N) == ApproachControl.Major && Exit(s.N, s.D) >= 0 && Source(s.N, s.D.Right) >= 0),
            s => s.N, "a main road");
        var (st, stop, enter) = Junction(s, Exit(s.N, s.D), before: 25, speed: 11);
        CrossingCar(st, enter, Source(s.N, s.D.Right), s.N);
        Plan.SpeedCap = 12;
        st.NoStopBefore = stop.BoxS;
        st.NoRushBefore = stop.BoxS + 5;
        st.Do[0] = Drive(p => p.SpeedCap = 11);
        st.Do[1] = Drive(p => p.StopAt = stop.StopS - 0.4);
        st.Do[2] = Barge(21);
        return st;
    }

    private Stage LeftTurn()
    {
        var s = Choose(TownSpots().Where(s => Control(s.P, s.N) is ApproachControl.PriorityRight or ApproachControl.Major
            && Exit(s.N, -s.D.Right) is >= 0 and var x && Plain(s.N, x) && Source(s.N, s.D) is >= 0 and var o && Plain(o, s.N)), s => s.N, "a left turn");
        var (st, _, enter) = Junction(s, Exit(s.N, -s.D.Right), before: 15);
        CrossingCar(st, enter, Source(s.N, s.D), s.N, lead: -0.8);
        st.Do[0] = Drive();
        st.Do[1] = Barge(6.5);
        st.Do[2] = Barge(6.5, horn: true);
        return st;
    }

    private Stage RoundaboutEntry()
    {
        var s = Choose(TownSpots().Where(s => City.Nodes[s.N].Roundabout && Exit(s.N, s.D) >= 0 && Source(s.N, -s.D.Right) >= 0), s => s.N, "a roundabout");
        var (st, stop, enter) = Junction(s, Exit(s.N, s.D), before: 13);
        Vehicle? car = null;
        st.Mark = () => car;
        int from = Source(s.N, -s.D.Right);
        st.Cues.Add((enter, () =>
        {
            // From the entry on our left, right round in front of us.
            int on = Exit(s.N, s.D.Right);
            car = Actor(on >= 0 ? [from, s.N, on] : [from, s.N, Exit(s.N, s.D)], 22, 8);
            car.RendezvousNode = s.N;
            car.RendezvousLead = 2.5;
        }));
        st.Do[0] = Drive();
        st.Do[1] = Barge(7);
        st.Do[2] = Drive();   // gives way as it should, then stops once on the ring (below)
        double still = 0;
        st.Each = () =>
        {
            if (_script == 2 && Nav.InNode == s.N && Plan.BrakeNow == 0) Plan.BrakeNow = 3.5;
            // Standing on the ring is never right: it blocks everyone behind and those who wait to come in.
            still = Nav.InNode == s.N && Math.Abs(Player.U) < 0.3 ? still + Dt : 0;
            if (still > 1.1)
                Fault("guided-ring-stop", Severity.Serious, "Stopped on the roundabout",
                    "Once on the ring you have priority: keep going and leave at your exit. Stopping there blocks the whole roundabout.", "priorities", 60);
        };
        return st;
    }

    // ---- signs and lights

    private Stage Amber(bool near)
    {
        var s = Choose(TownSpots().Where(s => Control(s.P, s.N) == ApproachControl.Light && Exit(s.N, s.D) >= 0), s => s.N, "a traffic light");
        var (st, stop, _) = Junction(s, Exit(s.N, s.D), before: near ? 8 : 32, speed: 11);
        Plan.SpeedCap = 11.3;
        SetLight(s.N, s.D, LightColor.Green, 0);
        st.Cues.Add((st.DecideS - 18, () => SetLight(s.N, s.D, LightColor.Green, 1)));
        st.OnDecide = () => { SetLight(s.N, s.D, LightColor.Amber, 0.05); _prevLight = LightColor.Green; };
        if (near)
        {
            st.Do[0] = Drive(p => { p.IgnorePriority = true; p.SpeedSet = 11.3; });
            st.Do[1] = BrakeNow(7.5);
            st.Do[2] = Drive(p => { p.IgnorePriority = true; p.BrakeNow = 5; });
            st.Each = () =>
            {
                if (_script == 2 && Player.U < 2.2) { Plan.BrakeNow = 0; Plan.SpeedSet = 2; }
                if (GuidedPhase == GuidedPhase.Driving && _pilot!.S > stop.BoxS && _pilot.S - 2 < stop.ExitS && City.LightFor(City.Nodes[s.N], s.D, Time) == LightColor.Red)
                    Fault("guided-dawdle", Severity.Serious, "Still in the junction on red",
                        "Once you decide to pass on amber, clear the junction at a steady speed.", "signs", 60);
            };
        }
        else
        {
            st.Do[0] = Drive();
            st.Do[1] = Barge(11.3);
            st.Do[2] = Barge(17);
            // Standing at the line on red is the end of it.
            st.Done = () => Player.U < 0.4 && SinceDecision > 5 && _pilot!.S + Player.Length / 2 < stop.BoxS;
        }
        return st;
    }

    private Stage BlockedExit()
    {
        var s = Choose(TownSpots().Where(s => Control(s.P, s.N) == ApproachControl.Light && Exit(s.N, s.D) is >= 0 and var x && Plain(s.N, x)),
            s => s.N, "a queue after a light");
        int exit = Exit(s.N, s.D);
        var (st, stop, _) = Junction(s, exit, before: 20);
        SetLight(s.N, s.D, LightColor.Green, 0);
        st.OnDecide = () => SetLight(s.N, s.D, LightColor.Green, 1);
        // Bumper to bumper, starting right behind the junction.
        Vehicle last = null!;
        for (int k = 3; k >= 0; k--)
        {
            last = Actor([s.N, exit], 3.4 + k * 6.4, 0, cruise: 0);
            last.Cruise = 0;
        }
        st.Mark = () => last;
        st.EndS = stop.ExitS + 40;
        st.TimeLimit = 14;
        st.Do[0] = Drive();
        st.Do[1] = Drive(p => p.IgnorePriority = true);
        st.Do[2] = Drive(p => { p.IgnorePriority = true; p.HornUntil = Time + 0.7; });
        st.Each = () =>
        {
            if (GuidedPhase == GuidedPhase.Driving && Player.U < 0.3 && Nav.InNode >= 0)
                Fault("box-block", Severity.Serious, "Stopped in the junction, blocking it",
                    "Do not enter a junction, even on green, unless there is room for your car on the other side.", "signs", 60);
        };
        st.Done = () => Player.U < 0.5 && SinceDecision > 5.5 && _pilot!.S + Player.Length / 2 < stop.BoxS + 0.2;
        return st;
    }

    private Stage RedRunner()
    {
        var s = Choose(TownSpots().Where(s => Control(s.P, s.N) == ApproachControl.Light && Exit(s.N, s.D) >= 0
            && Source(s.N, -s.D.Right) >= 0 && Exit(s.N, s.D.Right) >= 0), s => s.N, "a red-light runner");
        var (st, _, enter) = Junction(s, Exit(s.N, s.D), before: 19, speed: 10);
        SetLight(s.N, s.D, LightColor.Green, 0);
        CrossingCar(st, enter, Source(s.N, -s.D.Right), s.N, lead: 0.15, runsRed: true);
        st.OnDecide = () => SetLight(s.N, s.D, LightColor.Green, 2);
        st.Do[0] = Drive(p => p.SpeedCap = 4);
        st.Do[1] = Barge(10.5);
        st.Do[2] = Barge(12);
        return st;
    }

    private Stage NoEntry()
    {
        // A side street, right or left, that is one-way towards us.
        int Forbidden(Spot s) => new[] { s.D.Right, -s.D.Right }.Select(d => Exit(s.N, d, any: true))
            .FirstOrDefault(m => m >= 0 && !EdgeOf(s.N, m).Allows(s.N), -1);
        var s = Choose(TownSpots().Where(s => Control(s.P, s.N) is ApproachControl.Major or ApproachControl.PriorityRight or ApproachControl.Light
            && Exit(s.N, s.D) >= 0 && Forbidden(s) >= 0), s => s.N, "a no-entry street");
        var (st, stop, _) = Junction(s, Exit(s.N, s.D), before: 16);
        int wrong = Forbidden(s);
        if (City.Nodes[s.N].Control == NodeControl.Light)
        {
            SetLight(s.N, s.D, LightColor.Green, 0);
            st.OnDecide = () => SetLight(s.N, s.D, LightColor.Green, 0.5);
        }
        st.Do[0] = Drive(p => p.SpeedCap = 8);
        st.Do[1] = () =>
        {
            var seq = st.Path.NodeSeq;
            var nodes = seq.Take(seq.IndexOf(s.N) + 1).Append(wrong).ToList();
            nodes.Add(City.Nodes[wrong].Edges.Select(e => City.Edges[e].Other(wrong)).First(m => m != s.N));
            _pilot!.Path = st.Path = Path.Build(City, nodes);
            NewPlan(p => p.IgnorePriority = true);
            st.EndS = StopAtNode(st.Path, s.N).ExitS + 16;
        };
        st.Do[2] = Drive(p => { p.IgnorePriority = true; p.StopAt = stop.BoxS + 5; });
        return st;
    }

    private Stage TownEntry()
    {
        // The last stretch of open road (its limit 80 or more) before the one that enters the town.
        var r = Choose(WorldSpots().Where(s => EdgeOf(s.P, s.N) is { Zone: Zone.Rural, Slip: false, SpeedLimit: >= 80 } && Flows(s.P, s.N)
            && Source(s.P, -s.D) is >= 0 and var q && OpenRoad(EdgeOf(q, s.P)) && Flows(q, s.P)
            && Exit(s.N, s.D) is >= 0 and var x && EdgeOf(s.N, x) is { SpeedLimit: <= 60 } e && e.Zone != Zone.Mountain
            && (City.Nodes[s.N].Zone == Zone.City || City.Nodes[x].Zone == Zone.City)), s => s.N, "the entry of a town");
        int before = Source(r.P, -r.D);
        var path = PathAlong([before, r.P, r.N, Exit(r.N, r.D)]);
        double border = StopAtNode(path, r.N).BoxS;
        Plan.SpeedSet = 22;
        return new Stage
        {
            Each = () =>
            {
                if (GuidedPhase == GuidedPhase.Driving && _pilot!.S > border + 12 && Player.U > 18.6)
                    Fault("guided-town", Severity.Serious, "Too fast into the town",
                        "You must be down to the town limit when you pass the sign, so start slowing down before it.", "speed", 60);
            },
            Path = path, StartS = StopAtNode(path, r.P).BoxS - 30, Speed = 22, DecideS = border - 46, EndS = border + 62,
            Do =
            {
                [0] = Drive(p => p.SpeedCap = 14), [1] = Drive(p => p.SpeedSet = 22), [2] = Drive(p => p.SpeedSet = 20)
            }
        };
    }

    // ---- people and animals

    private Stage Zebra()
    {
        var s = Choose(TownSpots().Where(s => EdgeOf(s.P, s.N).HasCrosswalk && RunUp(s.P, s.D) >= 0 && Exit(s.N, s.D) >= 0), s => s.N, "a zebra crossing");
        var e = EdgeOf(s.P, s.N);
        var (st, _, _) = Junction(s, Exit(s.N, s.D));
        var centre = City.Nodes[e.A].Pos + e.Dir * e.CrosswalkS;
        double at = Along(st.Path, centre);
        st.StartS = Math.Max(2, Math.Min(st.StartS, at - 60));
        st.DecideS = at - 21;
        st.EndS = at + 10;
        var side = s.D.Right * (e.Half + 1);
        Pedestrian ped = Walker(centre + side, centre - side, 1.3, zebra: true);
        Plan.IgnorePeople = true;
        st.Cues.Add((st.DecideS - 7, () => ped.State = PedState.Crossing));
        st.Mark = () => ped;
        st.Do[0] = Drive();
        st.Do[1] = Drive(p => { p.IgnorePeople = true; p.Lateral = 0.5; p.SpeedSet = 9; });
        st.Do[2] = Barge(10, horn: true);
        return st;
    }

    private Stage HiddenZebra()
    {
        var run = Choose(SpotsIn(1, 1, 22, 22).Where(s => EdgeOf(s.P, s.N) is { Boulevard: true, OneWay: 0 } e && e.HasCrosswalk && Exit(s.N, s.D) >= 0
            && Source(s.P, -s.D) is >= 0 and var q && EdgeOf(q, s.P).Boulevard && Control(q, s.P) != ApproachControl.Stop && !City.Nodes[s.P].Roundabout && !City.Nodes[s.N].Roundabout), s => s.N, "a crossing on a boulevard");
        var e = EdgeOf(run.P, run.N);
        var path = PathAlong([Source(run.P, -run.D), run.P, run.N, Exit(run.N, run.D)]);
        var centre = City.Nodes[e.A].Pos + e.Dir * e.CrosswalkS;
        double at = Along(path, centre + run.D.Right * e.LaneOff);
        var st = new Stage { Path = path, StartS = Math.Max(1, at - 56), Speed = 9.5, DecideS = at - 20, EndS = at + 12 };
        SetLight(run.P, run.D, LightColor.Green, 1);
        // Waiting in the left-hand lane, its bumper 2.5 m from the stripes.
        var car = AddVehicle(Path.Build(City, path.NodeSeq), at - City.CrosswalkHalf - 4.8, VehicleKind.Van, _rng.Next(8), 0, scenario: true);
        car.Speed = 0;
        car.Cruise = 0;
        car.Lateral = car.LateralTarget = -City.LaneWidth;
        car.Place();
        var ped = Walker(centre + run.D.Right * (e.Median + 0.9), centre + run.D.Right * (e.Half + 1), 1.3, zebra: true);
        Plan.IgnorePeople = true;
        Plan.SpeedCap = 10;
        st.Cues.Add((st.DecideS - 4, () => ped.State = PedState.Crossing));
        st.Mark = () => car;
        st.Do[0] = Drive();
        st.Do[1] = Barge(10);
        st.Do[2] = Barge(10, horn: true);
        return st;
    }

    private Stage TurnPedestrian()
    {
        var s = Choose(TownSpots().Where(s => Control(s.P, s.N) is ApproachControl.Light or ApproachControl.Major
            && Exit(s.N, s.D.Right) is >= 0 and var x && Plain(s.N, x)), s => s.N, "a right turn");
        int exit = Exit(s.N, s.D.Right);
        var (st, stop, _) = Junction(s, exit, before: 13, speed: 8);
        Plan.SpeedCap = 8;
        if (City.Nodes[s.N].Control == NodeControl.Light)
        {
            SetLight(s.N, s.D, LightColor.Green, 0);
            st.OnDecide = () => SetLight(s.N, s.D, LightColor.Green, 0.5);
        }
        // Across the street we turn into, just behind the corner.
        var o = Dir(s.N, exit);
        var centre = City.Nodes[s.N].Pos + o * (BoxOf(s.N) + 4.5);
        double half = EdgeOf(s.N, exit).Half + 1;
        var ped = Walker(centre - o.Right * half, centre + o.Right * half, 1.15);
        st.Cues.Add((st.DecideS - 2, () => ped.State = PedState.Crossing));
        Plan.IgnorePeople = true;
        st.Mark = () => ped;
        st.EndS = stop.ExitS + 14;
        st.Do[0] = Drive();
        st.Do[1] = Barge(5.5);
        st.Do[2] = Barge(5.5, horn: true);
        return st;
    }

    private Stage ChildRunsOut()
    {
        var s = Choose(TownSpots().Where(s => Exit(s.N, s.D) >= 0 && RunUp(s.P, s.D) >= 0
            && !(EdgeOf(s.P, s.N) is { HasCrosswalk: true } e && Math.Abs((e.A == s.P ? e.CrosswalkS : e.Length - e.CrosswalkS) - 44) < 14)), s => s.N, "a street with a child");
        var (st, _, _) = Junction(s, Exit(s.N, s.D));
        var centre = City.Nodes[s.P].Pos + s.D * 44;
        var side = s.D.Right * (EdgeOf(s.P, s.N).Half + 1.2);
        double at = Along(st.Path, centre);
        var child = Walker(centre + side, centre - side, 1.9, child: true, jay: true);
        st.DecideS = at - 18;
        st.EndS = at + 10;
        st.OnDecide = () => { child.State = PedState.Crossing; child.Pos += child.Heading * 0.4; };
        st.Mark = () => child;
        st.Do[0] = Drive();
        st.Do[1] = Drive(p => { p.IgnorePeople = p.IgnoreTraffic = true; p.Lateral = -2.6; p.SpeedSet = 9.5; });
        st.Do[2] = Barge(10, horn: true);
        return st;
    }

    private Stage SchoolZone()
    {
        var s = Choose(SpotsIn(1, 1, 22, 22).Where(s => EdgeOf(s.P, s.N) is { School: true, OneWay: 0 } && Exit(s.N, s.D) >= 0
            && Source(s.P, -s.D) is >= 0 and var q && Plain(q, s.P) && EdgeOf(q, s.P).SpeedLimit == 60 && Flows(q, s.P)), s => s.N, "a school");
        var path = PathAlong([Source(s.P, -s.D), s.P, s.N, Exit(s.N, s.D)]);
        var border = StopAtNode(path, s.P);
        Plan.SpeedSet = 13.5;
        return new Stage
        {
            Path = path, StartS = 3, Speed = 13.5, DecideS = border.BoxS - 24, EndS = StopAtNode(path, s.N).BoxS - 8,
            Do =
            {
                [0] = Drive(p => p.SpeedCap = 8), [1] = Drive(p => p.SpeedSet = 13.5), [2] = Drive(p => p.SpeedSet = 12)
            }
        };
    }

    private Stage Herd()
    {
        var run = Choose(Runs(3, OpenRoad), r => r[1], "a herd");
        var path = PathAlong(run);
        double at = StopAtNode(path, run[2]).ExitS + 22;
        var (centre, d) = path.Sample(at);
        double lane = EdgeOf(run[2], run[3]).LaneOff, half = EdgeOf(run[2], run[3]).Half;
        centre += d.Right * -lane;
        var herd = new List<Pedestrian>();
        int count = 8;
        for (int k = 0; k <= count; k++)
        {
            bool shepherd = k == count;
            double along = (_rng.NextDouble() - 0.5) * 7, reach = half + 1.5 + _rng.NextDouble() * 2.5;
            var ped = Walker(centre + d * along + d.Right * reach, centre + d * (along + _rng.NextDouble() - 0.5) - d.Right * (half + 3), shepherd ? 1.0 : 0.9 + _rng.NextDouble() * 0.5);
            ped.Animal = true;
            ped.Outfit = shepherd ? 1 : 6;
            herd.Add(ped);
        }
        Plan.IgnorePeople = true;
        Plan.SpeedCap = 14;
        var st = new Stage { Path = path, StartS = at - 110, Speed = 14, DecideS = at - 44, EndS = at + 14, TimeLimit = 30, Mark = () => herd[0] };
        st.Cues.Add((st.DecideS - 14, () => { foreach (var p in herd) p.State = PedState.Crossing; }));
        st.Do[0] = Drive();
        st.Do[1] = Drive(p => { p.IgnorePeople = true; p.SpeedCap = 6; p.HornUntil = Time + 2; });
        st.Do[2] = Drive(p => { p.IgnorePeople = true; p.SpeedSet = 14; p.Lateral = -3; });
        return st;
    }

    // ---- sharing the road

    private Stage Obstacle(bool mine)
    {
        // The oncoming car arrives from the next street without having to stop.
        var s = Choose(TownSpots().Where(s => !EdgeOf(s.P, s.N).HasCrosswalk && RunUp(s.P, s.D) >= 0 && Source(s.N, s.D) is >= 0 and var x && Plain(x, s.N) && Flows(x, s.N)
            && EdgeOf(s.N, x).Allows(s.N)), s => s.N, "an obstacle");
        int far = Source(s.N, s.D);
        var (st, _, enter) = Junction(s, far);
        double at = mine ? 42 : 40;                         // metres from P
        var spot = City.Nodes[s.P].Pos + s.D * at;
        var own = Path.Build(City, mine ? [s.P, s.N] : [s.N, s.P]);
        var lorry = AddVehicle(own, Along(own, spot), VehicleKind.Parked, 7, 0, scenario: true);
        lorry.Place();
        double there = Along(st.Path, spot);
        st.DecideS = there - (mine ? 21 : 27);
        st.EndS = there + 15;
        Vehicle? car = null;
        st.Cues.Add((Math.Max(st.StartS, st.DecideS - 26), () =>
        {
            car = Actor([far, s.N, s.P], 6, 9);
            double meet = Along(car.Path, spot);
            _meetPoint = spot;
            car.RendezvousS = mine ? meet + 4 : meet - 8;
        }));
        st.OnDecide = () => { if (car != null) car.RendezvousS = double.NaN; };
        st.Mark = () => mine ? lorry : car;
        if (mine)
        {
            st.Do[0] = Drive(p => p.MayPass = true);
            st.Do[1] = Drive(p => { p.IgnoreTraffic = true; p.Lateral = -3.4; p.SpeedSet = 8; });
            st.Do[2] = Drive(p => { p.IgnoreTraffic = true; p.Lateral = -3.4; p.SpeedSet = 8; p.HornUntil = Time + 0.7; });
        }
        else
        {
            st.NoStopBefore = st.NoRushBefore = there;
            st.Do[0] = Drive(p => p.SpeedCap = 8);
            st.Do[1] = Drive(p => p.StopAt = st.DecideS + 12);
            st.Do[2] = Barge(19);
        }
        return st;
    }

    private Stage AmbulanceBehind()
    {
        var run = Choose(Runs(5, OpenRoad), r => r[1], "an ambulance");
        var path = PathAlong(run);
        Plan.SpeedCap = 13;
        Plan.IgnoreSiren = true;
        var st = new Stage { Path = path, StartS = 45, Speed = 13, EndS = EndOf(path, run), TimeLimit = 16 };
        var amb = AddVehicle(Path.Build(City, path.NodeSeq), 2, VehicleKind.Ambulance, 0, 21, scenario: true);
        amb.Speed = 16;
        amb.Place();
        st.DecideWhen = () => Ahead(amb) > -24;
        st.Mark = () => amb;
        st.NoRushBefore = st.EndS;
        st.Done = () => Ahead(amb) > 16;
        st.Do[0] = Drive();
        st.Do[1] = Drive(p => { p.IgnoreSiren = true; p.SpeedSet = 26; });
        st.Do[2] = BrakeNow(7.5);
        return st;
    }

    private Stage PassScooter()
    {
        var run = Choose(Runs(5, e => OpenRoad(e) && !e.NoOvertake), r => r[1], "a scooter to pass");
        var path = PathAlong(run);
        Plan.SpeedCap = 13;
        Plan.Headway = 1.1;
        var st = new Stage { Path = path, StartS = 4, Speed = 13, EndS = EndOf(path, run), TimeLimit = 14 };
        var moto = AddVehicle(Path.Build(City, path.NodeSeq), 36, VehicleKind.Scooter, _rng.Next(8), 8.5, scenario: true);
        moto.Speed = 8.5;
        moto.Place();
        st.DecideWhen = () => Ahead(moto) < 21;
        st.Mark = () => moto;
        double passed = double.PositiveInfinity;
        st.Each = () =>
        {
            double f = Ahead(moto), side = Math.Abs(Vec2.Dot(moto.Pos - Player.Pos, Player.Heading.Right)) - (moto.Width + Player.Width) / 2;
            if (GuidedPhase == GuidedPhase.Driving && Math.Abs(f) < 3 && side < 0.9)
                Fault("close-pass", Severity.Serious, "Passed the scooter too close",
                    "Leave at least 1 metre to the side when you pass a two-wheeler. If you do not have that room, wait behind.", "vulnerable", 60);
            if (f > -11 || !double.IsInfinity(passed)) return;
            passed = Time;
            Plan.Lateral = 0;
        };
        st.Done = () => Time > passed + 3;
        st.Do[0] = Drive(p => { p.IgnoreTraffic = true; p.Lateral = -3.3; p.SpeedSet = 15; });
        st.Do[1] = Drive(p => { p.IgnoreTraffic = true; p.Lateral = -1.75; p.SpeedSet = 14; });
        st.Do[2] = Drive(p => { p.IgnoreTraffic = true; p.Lateral = -1.7; p.SpeedSet = 14; p.HornUntil = Time + 0.7; });
        return st;
    }

    private Stage BeingOvertaken()
    {
        var run = Choose(Runs(6, e => OpenRoad(e) && !e.NoOvertake).Concat(Runs(5, e => OpenRoad(e) && !e.NoOvertake)), r => r[1], "being overtaken");
        var path = PathAlong(run);
        Plan.SpeedCap = 15;
        var st = new Stage { Path = path, StartS = 34, Speed = 15, EndS = EndOf(path, run), TimeLimit = 10 };
        var car = AddVehicle(Path.Build(City, path.NodeSeq), 12, VehicleKind.Car, _rng.Next(8), 20, scenario: true);
        car.Speed = 19;
        car.Lateral = car.LateralTarget = -3.5;
        car.Bypass = Player;
        car.Aggression = 0.6;
        car.Place();
        st.DecideWhen = () => Ahead(car) > -4.5;
        st.Mark = () => car;
        st.Done = () => Ahead(car) > 14;
        st.Do[0] = Drive(p => p.SpeedCap = 14);
        st.Do[1] = Drive(p => p.SpeedSet = 26);
        st.Do[2] = Drive(p => { p.SpeedCap = 15; p.Lateral = -1.8; });
        return st;
    }

    private Stage SolidLine()
    {
        bool Solid(Edge e) => e is { NoOvertake: true, Zone: Zone.Rural or Zone.Mountain, OneWay: 0, Lanes: 1, Slip: false } && !e.HasNarrow;
        var run = Choose(Runs(3, Solid), r => r[1], "a tractor on a continuous line");
        var path = PathAlong(run);
        Plan.SpeedCap = 9;
        Plan.Headway = 1.4;
        var st = new Stage { Path = path, StartS = 6, Speed = 8, EndS = EndOf(path, run), TimeLimit = 9 };
        var tractor = AddVehicle(Path.Build(City, path.NodeSeq), 36, VehicleKind.Tractor, _rng.Next(8), 5, scenario: true);
        tractor.Speed = 5;
        tractor.Place();
        st.DecideWhen = () => Ahead(tractor) < 19;
        st.Mark = () => tractor;
        st.Do[0] = Drive();
        st.Do[1] = Drive(p => { p.IgnoreTraffic = true; p.Lateral = -3.4; p.SpeedSet = 11; });
        st.Do[2] = Drive(p => { p.Lateral = -1.8; p.Headway = 1; });
        return st;
    }

    private Stage Accident()
    {
        var run = Choose(Runs(3, OpenRoad), r => r[1], "an accident");
        var path = PathAlong(run);
        double at = StopAtNode(path, run[2]).ExitS + 20;
        var wreck = AddVehicle(Path.Build(City, path.NodeSeq), at, VehicleKind.Car, _rng.Next(8), 0, scenario: true);
        wreck.Speed = 0;
        wreck.Lateral = wreck.LateralTarget = 1.4;
        wreck.KnockYaw = 0.8;
        wreck.StruckTimer = 1e6;      // stays put, hazard lights on
        wreck.Damage.Hit(wreck.Length / 2, 0.3, 14, wreck.Length, wreck.Width, 0);
        wreck.Damage.Hit(wreck.Length / 2, -0.5, 11, wreck.Length, wreck.Width, 5);
        wreck.Place();
        Plan.SpeedCap = 13;
        Plan.IgnoreTraffic = true;
        var st = new Stage { Path = path, StartS = at - 100, Speed = 13, DecideS = at - 38, EndS = at + 14, Mark = () => wreck, TimeLimit = 20 };
        double still = 0;
        st.Done = () => still > 1 && SinceDecision > 3;
        st.Each = () =>
        {
            double gap = Ahead(wreck) - (wreck.Length + Player.Length) / 2;
            still = Math.Abs(Player.U) < 0.6 ? still + Dt : 0;
            if (GuidedPhase == GuidedPhase.Driving && gap < -2)
                Fault("guided-accident", Severity.Serious, "Drove past the accident",
                    "Somebody may be hurt. Stop safely before the wreck, warn the others, call 15, 19 or 177, then help.", "emergency", 60);
            if (still > 0.6 && gap is > -2 and < 7)
                Fault("guided-accident-close", Severity.Serious, "Stopped right next to the wreck",
                    "Stop well before it, about 15 metres back on the verge if you can. Leaking fuel, fire and the traffic coming past are dangers too.", "emergency", 60);
        };
        st.Do[0] = Drive(p => { p.StopAt = at - 14; p.Lateral = 0.8; });
        st.Do[1] = Drive(p => { p.IgnoreTraffic = true; p.Lateral = -2.6; p.SpeedCap = 4; });
        st.Do[2] = Drive(p => { p.IgnoreTraffic = true; p.StopAt = at - 4; });
        return st;
    }

    // ---- speed and conditions

    private Stage Following()
    {
        var run = Choose(Runs(6, OpenRoad).Concat(Runs(5, OpenRoad)), r => r[1], "following a car");
        var path = PathAlong(run);
        const double speed = 13;
        Plan.SpeedCap = 24;
        Plan.Headway = 0.6;
        var st = new Stage { Path = path, StartS = 4, Speed = speed, DecideS = 45, EndS = EndOf(path, run), TimeLimit = 16 };
        var car = AddVehicle(Path.Build(City, path.NodeSeq), 4 + 4.4 + 12, VehicleKind.Car, _rng.Next(8), speed, scenario: true);
        car.Speed = speed;
        car.Place();
        st.Mark = () => car;
        bool braked = false;
        double brakeAt = double.PositiveInfinity;
        st.Each = () =>
        {
            // The reason for the gap: after a while the car in front brakes as hard as it can.
            if (!braked && SinceDecision > 5) { braked = true; brakeAt = Time; car.BrakeTest = BrakeTestState.Braking; }
            // Too close, the driver reacts after a second, like anybody.
            if (_script > 0 && Time > brakeAt + 1) Plan.BrakeNow = 7;
        };
        st.Done = () => braked && Time > brakeAt + 3 && Player.U < 1;
        st.Do[0] = Drive(p => { p.Headway = 2.6; p.SpeedCap = speed; });
        st.Do[1] = Drive(p => { p.Headway = 0.6; p.SpeedCap = 24; });
        st.Do[2] = Drive(p => { p.Headway = 0.6; p.SpeedCap = 24; p.Lateral = -1; });
        var each = st.Each;
        st.Each = () => { each(); if (_script > 0 && braked) Plan.IgnoreTraffic = true; };
        return st;
    }

    private Stage NightStreet()
    {
        var run = Choose(Runs(3, e => e is { Zone: Zone.City, OneWay: 0, Lanes: 1, School: false }, noJunctions: false), r => r[1], "a street at night");
        var path = PathAlong(run);
        Plan.SpeedCap = 10;
        return new Stage
        {
            Path = path, StartS = 4, Speed = 9, DecideS = 40, EndS = StopAtNode(path, run[2]).ExitS + 40, TimeLimit = 9,
            Do = { [0] = () => { Player.Lights = true; NewPlan(p => p.SpeedCap = 10); }, [1] = Drive(p => p.SpeedCap = 10), [2] = Drive(p => p.SpeedCap = 10) }
        };
    }

    private Stage BadWeather(double speed, double calm, double brake, double maxKmh)
    {
        var run = Choose(Runs(6, OpenRoad).Concat(Runs(5, OpenRoad)), r => r[1], "bad weather");
        var path = PathAlong(run);
        Plan.SpeedSet = speed;
        return new Stage
        {
            Path = path, StartS = 3, Speed = speed, DecideS = 55, EndS = EndOf(path, run), TimeLimit = 9, MaxKmh = maxKmh,
            Do = { [0] = Drive(p => p.SpeedCap = calm), [1] = Drive(p => p.SpeedSet = speed), [2] = BrakeNow(brake) }
        };
    }

    private Stage SharpBend()
    {
        bool Country(int a, int b) => EdgeOf(a, b) is { Zone: Zone.Rural or Zone.Mountain, HasNarrow: false };
        var s = Choose(WorldSpots().Where(s => City.Nodes[s.N].Bend && City.Nodes[s.P].Degree == 2 && Country(s.P, s.N) && Source(s.P, -s.D) is >= 0 and var q && Country(q, s.P)), s => s.N, "a bend");
        int exit = City.Nodes[s.N].Edges.Select(e => City.Edges[e].Other(s.N)).First(m => m != s.P);
        var path = PathAlong([Source(s.P, -s.D), s.P, s.N, exit]);
        var bend = StopAtNode(path, s.N);
        double fast = Math.Min(19.5, MathUtil.Ms(EdgeOf(s.P, s.N).SpeedLimit));
        Plan.SpeedSet = fast;
        return new Stage
        {
            Path = path, StartS = StopAtNode(path, s.P).BoxS - 45, Speed = fast, DecideS = bend.BoxS - 48, EndS = bend.ExitS + 14,
            Do =
            {
                [0] = Drive(),
                [1] = Drive(p => p.SpeedSet = fast),
                [2] = Drive(p => p.SpeedSet = fast)
            },
            Each = () => { if (_script == 2 && _pilot!.S > bend.BoxS + 2) Plan.BrakeNow = 7; }
        };
    }

    // ---- mountain and motorway

    private Stage Narrow(bool uphill)
    {
        var places = WorldSpots().Where(s => EdgeOf(s.P, s.N) is { HasNarrow: true, Works: false } e && e.PriorityFrom == s.P == uphill
            && City.Nodes[s.P].Degree == 2 && City.Nodes[s.N].Degree == 2).ToList();
        // Best where the road is straight on both sides, so that the lorry can be seen coming.
        var open = places.Where(s => Source(s.P, -s.D) >= 0 && Exit(s.N, s.D) >= 0).ToList();
        var s = Choose(open.Count > 0 ? open : places, s => s.N, "a narrow road");
        int before = City.Nodes[s.P].Edges.Select(e => City.Edges[e].Other(s.P)).First(m => m != s.N);
        int after = City.Nodes[s.N].Edges.Select(e => City.Edges[e].Other(s.N)).First(m => m != s.P);
        var path = PathAlong([before, s.P, s.N, after]);
        var nw = path.Narrows.First(n => n.Edge == EdgeOf(s.P, s.N).Id);
        Plan.SpeedCap = 9;
        var st = new Stage
        {
            Path = path, Speed = 8, StartS = Math.Max(2, nw.EnterS - 78), DecideS = nw.EnterS - (uphill ? 27 : 30), EndS = nw.ExitS + 8, TimeLimit = 32
        };
        Vehicle? lorry = null;
        st.Mark = () => lorry;
        st.Cues.Add((st.StartS, () =>
        {
            lorry = SetupNarrow(EdgeOf(s.P, s.N), s.P, nw.EnterS - _pilot!.S)?.Main;
            if (uphill && lorry != null) lorry.Speed = lorry.Cruise = 5.5;   // gets there a little after us, and has to wait
        }));
        st.Do[0] = Drive();
        if (uphill)
        {
            st.NoStopBefore = st.NoRushBefore = nw.EnterS;
            st.Do[1] = Drive(p => p.StopAt = nw.EnterS - 13);
            st.Do[2] = Barge(17);
        }
        else
        {
            st.Do[1] = Barge(10);
            st.Do[2] = Barge(10, horn: true);
        }
        return st;
    }

    private Stage MotorwayJoin()
    {
        var s = Choose(WorldSpots().Where(s => EdgeOf(s.P, s.N).Slip && Exit(s.N, s.D) is >= 0 and var x && EdgeOf(s.N, x) is { Zone: Zone.Motorway, Slip: false }
            && Source(s.P, -s.D) >= 0 && !TollAfter(s.N, s.D)), s => s.N, "a slip road");
        var nodes = new List<int> { Source(s.P, -s.D), s.P, s.N };
        while (nodes.Count < 8 && Exit(nodes[^1], s.D) is >= 0 and var x) nodes.Add(x);
        var path = Path.Build(City, nodes);
        double slip = StopAtNode(path, s.P).ExitS, main = StopAtNode(path, s.N).BoxS;
        Plan.SpeedCap = 13;
        var st = new Stage { Path = path, StartS = slip + 1, Speed = 12, DecideS = slip + 16, EndS = main + 70, TimeLimit = 14 };
        // Fast traffic in the left-hand lane, already level with the start of the slip road.
        var car = AddVehicle(Path.Build(City, nodes), Math.Max(1, slip - 30), VehicleKind.Car, _rng.Next(8), 27, scenario: true);
        car.Speed = 20;
        car.Accel = 3;
        car.StopDoneNode = s.P;
        car.Lateral = car.LateralTarget = -City.LaneWidth;
        car.Place();
        st.Mark = () => car;
        st.Each = () =>
        {
            if (GuidedPhase == GuidedPhase.Driving && _pilot!.S > main && _pilot.S < main + 20 && Player.U < 16)
                Fault("guided-merge", Severity.Serious, "Joined the motorway too slowly",
                    "Use the slip road to reach the speed of the traffic, then merge into a gap.", "motorway", 60);
        };
        st.Do[0] = Drive(p => { p.IgnorePriority = true; p.SpeedSet = 26; p.Signal = -1; p.SignalUntil = Time + 5; });
        st.Do[1] = Drive(p => p.StopAt = main - 3);
        st.Do[2] = Drive(p => { p.IgnorePriority = true; p.SpeedSet = 11; });
        return st;
    }

    private Stage MotorwayLorry()
    {
        // (away from the toll plazas, where the lanes widen to the booths)
        // Long runs first; since the toll plazas and the interchanges came in, five blocks of plain motorway may be all there is.
        static bool Plain(Edge e) => e is { Zone: Zone.Motorway, Slip: false, Toll: false, NearToll: false };
        var run = Choose(Runs(8, Plain).Concat(Runs(7, Plain)).Concat(Runs(6, Plain)).Concat(Runs(5, Plain)), r => r[1], "a lorry on the motorway");
        var path = PathAlong(run, 2);
        Plan.SpeedCap = 28;
        Plan.Headway = 1.2;
        var st = new Stage { Path = path, StartS = 3, Speed = 27, EndS = EndOf(path, run), TimeLimit = 15 };
        var lorry = AddVehicle(Path.Build(City, path.NodeSeq), 78, VehicleKind.Truck, _rng.Next(8), 17, scenario: true);
        lorry.Speed = 17;
        lorry.Place();
        st.DecideWhen = () => Ahead(lorry) < 52;
        st.Mark = () => lorry;
        double passed = double.PositiveInfinity;
        st.Each = () =>
        {
            if (Ahead(lorry) > -20 || !double.IsInfinity(passed)) return;
            passed = Time;
            Plan.Lateral = 0;
        };
        st.Done = () => Time > passed + 3.5;
        st.Do[0] = Drive(p => { p.IgnoreTraffic = true; p.Lateral = -City.LaneWidth; p.SpeedSet = 28; });
        st.Do[1] = Drive(p => { p.IgnoreTraffic = true; p.Lateral = 2.2; p.SpeedSet = 28; });
        st.Do[2] = Drive(p => p.Headway = 0.25);
        return st;
    }
}
