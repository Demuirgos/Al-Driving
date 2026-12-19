namespace ElDriving.Sim;

public enum ScenarioType
{
    CrossStop, CrossYield, PriorityRight, FromLeft, MinorWaits, LightCross,
    Pedestrian, ObstacleMine, ObstacleTheirs, Emergency, LeadBrake,
    Roundabout, SlowVehicle, Animals, NarrowUphill, NarrowDownhill,
    RedRunner, Jaywalker, CutIn,
    Breakdown, Cyclist, PedestrianGroup,
    GrandTaxi
}

public sealed class ActiveScenario
{
    public ScenarioType Type;
    public double Start;
    public int Node = -1;
    public int Edge = -1;
    public int ExitNode = -1;
    public Vehicle? Main;
    public Vehicle? Obstacle;
    public Vehicle? Obstacle2;   // the other car of an accident
    public Pedestrian? Ped;
    public int EventsAtStart;
    public double Hesitation;
    public List<Pedestrian> Herd = new();
    public Vec2 Point;
    public bool Flag;
}

/// <summary>Stages hidden situations ahead of the player, chosen from the lessons being tested.</summary>
public sealed partial class Simulation
{
    public static readonly Dictionary<ScenarioType, string[]> ScenarioLessons = new()
    {
        [ScenarioType.CrossStop] = new[] { "signs", "priorities" },
        [ScenarioType.CrossYield] = new[] { "signs", "priorities" },
        [ScenarioType.PriorityRight] = new[] { "priorities" },
        [ScenarioType.FromLeft] = new[] { "priorities" },
        [ScenarioType.MinorWaits] = new[] { "priorities" },
        [ScenarioType.LightCross] = new[] { "signs" },
        [ScenarioType.Pedestrian] = new[] { "vulnerable" },
        [ScenarioType.ObstacleMine] = new[] { "sharing" },
        [ScenarioType.ObstacleTheirs] = new[] { "sharing" },
        [ScenarioType.Emergency] = new[] { "emergency" },
        [ScenarioType.LeadBrake] = new[] { "speed" },
        [ScenarioType.Roundabout] = new[] { "priorities" },
        [ScenarioType.SlowVehicle] = new[] { "sharing", "country" },
        [ScenarioType.Animals] = new[] { "vulnerable", "country" },
        [ScenarioType.NarrowUphill] = new[] { "sharing", "signs", "country" },
        [ScenarioType.NarrowDownhill] = new[] { "sharing", "signs", "country" },
        [ScenarioType.RedRunner] = new[] { "priorities", "signs" },
        [ScenarioType.Jaywalker] = new[] { "vulnerable" },
        [ScenarioType.CutIn] = new[] { "sharing", "speed" },
        [ScenarioType.Breakdown] = new[] { "emergency" },
        [ScenarioType.Cyclist] = new[] { "vulnerable" },
        [ScenarioType.PedestrianGroup] = new[] { "vulnerable", "country" },
        [ScenarioType.GrandTaxi] = new[] { "sharing", "speed" },
    };

    public ActiveScenario? Scenario => _scenario;
    public Dictionary<ScenarioType, int> ScenarioCounts { get; } = new();

    private ActiveScenario? _scenario;
    private double _cooldownUntil = 5;
    private double _directorTimer;
    private Vec2 _meetPoint;

    private bool Enabled(ScenarioType t)
        => Drill != null ? DrillAllows(t) : Config.Lessons.Count == 0 || ScenarioLessons[t].Any(Config.Lessons.Contains);

    private void Direct(double dt)
    {
        if (_scenario != null) { UpdateScenario(dt); return; }
        if (Time < _cooldownUntil) return;
        _directorTimer += dt;
        if (_directorTimer < 0.5) return;
        _directorTimer = 0;
        if (Nav.Edge < 0 || Nav.InNode >= 0 || Nav.Surface != Surface.Road) return;

        var options = new List<(ScenarioType type, Func<ActiveScenario?> setup)>();
        AddIntersectionOptions(options);
        AddRoadOptions(options);
        AddCountryOptions(options);
        AddMoreOptions(options);
        AddRoadsideOptions(options);
        if (options.Count == 0) return;

        // Prefer the situation that has been tested least so far.
        int Count(ScenarioType t) => ScenarioCounts.TryGetValue(t, out var c) ? c : 0;
        foreach (var (type, setup) in options.OrderBy(o => Count(o.type) + _rng.NextDouble() * 0.9))
        {
            var sc = setup();
            if (sc == null) continue;
            sc.Type = type;
            sc.Start = Time;
            sc.EventsAtStart = Events.Count;
            ScenarioCounts[type] = Count(type) + 1;
            _scenario = sc;
            return;
        }
    }

    private int NextAfterToward()
    {
        if (Route.Count >= 2) return Route[1];
        if (Route.Count == 1) return DestExitNode(Route[0]);
        return -1;
    }

    // ------------------------------------------------------------------ option builders

    private void AddIntersectionOptions(List<(ScenarioType, Func<ActiveScenario?>)> options)
    {
        if (Route.Count == 0 || Route[0] != Nav.Toward) return;
        if (Nav.DistToBox < 28 || Nav.DistToBox > 60) return;
        var node = City.Nodes[Nav.Toward];
        if (node.Degree < 3 || City.Directed?.Node == node.Id) return;   // an officer is busy enough
        var dirIn = Nav.TravelDir;
        if (node.Roundabout)
        {
            if (Enabled(ScenarioType.Roundabout)) options.Add((ScenarioType.Roundabout, () => SetupRoundabout(node)));
            return;
        }
        var ctrl = City.ControlFor(node, dirIn);
        int exit = NextAfterToward();

        var fromRight = new List<int>(); var fromLeft = new List<int>();
        foreach (var eid in node.Edges)
        {
            var e = City.Edges[eid];
            int m = e.Other(node.Id);
            if (m == Nav.From || !e.Allows(m)) continue;
            var dm = (node.Pos - City.Nodes[m].Pos).Normalized;
            if (Vec2.Dot(dm, -dirIn.Right) > 0.9) fromRight.Add(m);
            else if (Vec2.Dot(dm, dirIn.Right) > 0.9) fromLeft.Add(m);
        }
        var sides = fromRight.Concat(fromLeft).ToList();

        void Add(ScenarioType t, List<int> sources)
        {
            if (!Enabled(t) || sources.Count == 0) return;
            options.Add((t, () => SetupCrossCar(node, sources[_rng.Next(sources.Count)], exit)));
        }

        switch (ctrl)
        {
            case ApproachControl.Stop: Add(ScenarioType.CrossStop, sides); break;
            case ApproachControl.Yield: Add(ScenarioType.CrossYield, sides); break;
            case ApproachControl.PriorityRight:
                Add(ScenarioType.PriorityRight, fromRight);
                Add(ScenarioType.FromLeft, fromLeft);
                break;
            case ApproachControl.Major: Add(ScenarioType.MinorWaits, sides); break;
            case ApproachControl.Light:
                Add(ScenarioType.LightCross, sides);
                // A driver from the side street who runs the red as we arrive on green.
                if (Enabled(ScenarioType.RedRunner) && sides.Count > 0 && City.LightFor(node, dirIn, Time) == LightColor.Green
                    && City.LightFor(node, dirIn, Time + Nav.DistToBox / Math.Max(Player.Speed, 4) + 1) == LightColor.Green)
                    options.Add((ScenarioType.RedRunner, () => SetupRedRunner(node, sides[_rng.Next(sides.Count)], exit)));
                break;
        }
    }

    private void AddRoadOptions(List<(ScenarioType, Func<ActiveScenario?>)> options)
    {
        var edge = City.Edges[Nav.Edge];
        double speed = Player.Speed;

        // Pedestrian on a crossing ahead (this street or the next one).
        if (Enabled(ScenarioType.Pedestrian))
        {
            if (edge.HasCrosswalk)
            {
                double cwFromFrom = Nav.Toward == edge.B ? edge.CrosswalkS : edge.Length - edge.CrosswalkS;
                double ahead = cwFromFrom - Nav.S;
                if (ahead > 20 && ahead < 55) options.Add((ScenarioType.Pedestrian, () => SetupPedestrian(edge)));
            }
            int nx = NextAfterToward();
            if (nx >= 0 && Nav.DistToBox < 25 && Route.Count > 0)
            {
                var e2 = City.EdgeBetween(Nav.Toward, nx);
                if (e2 != null && e2.HasCrosswalk) options.Add((ScenarioType.Pedestrian, () => SetupPedestrian(e2)));
            }
        }

        // Obstacle on the next street with oncoming traffic.
        if ((Enabled(ScenarioType.ObstacleMine) || Enabled(ScenarioType.ObstacleTheirs))
            && Route.Count > 0 && Nav.DistToBox > 25 && Nav.DistToBox < 65)
        {
            int nx = NextAfterToward();
            var e2 = nx >= 0 ? City.EdgeBetween(Nav.Toward, nx) : null;
            if (e2 != null && e2.OneWay == 0 && e2.Lanes < 2 && !e2.School && e2.Id != DestEdge && e2.Zone is Zone.City or Zone.Rural && !e2.HasNarrow && e2.Structure == Structure.None
                && !City.Nodes[Nav.Toward].Roundabout && !City.Nodes[nx].Roundabout)
            {
                if (Enabled(ScenarioType.ObstacleMine)) options.Add((ScenarioType.ObstacleMine, () => SetupObstacle(Nav.Toward, nx, mine: true)));
                if (Enabled(ScenarioType.ObstacleTheirs)) options.Add((ScenarioType.ObstacleTheirs, () => SetupObstacle(Nav.Toward, nx, mine: false)));
            }
        }

        // Ambulance from behind.
        if (Enabled(ScenarioType.Emergency) && edge.OneWay == 0 && edge.Zone != Zone.Mountain && Nav.S > 30 && Nav.DistToBox > 25 && speed > 4)
            options.Add((ScenarioType.Emergency, SetupEmergency));

        // Someone steps out between the parked cars, away from any crossing.
        if (Enabled(ScenarioType.Jaywalker) && edge.Street && edge.Structure == Structure.None && edge.Lanes < 2 && speed > 4
            && Nav.DistToBox > 40 + speed * 2.6)
            options.Add((ScenarioType.Jaywalker, () => SetupJaywalker(edge)));

        // A driver overtakes on the boulevard or the motorway and cuts in sharply in front.
        if (Enabled(ScenarioType.CutIn) && (edge.Lanes >= 2 || edge.Zone == Zone.Motorway) && !edge.Slip && !edge.BusLane && speed > 7
            && Nav.LatOwn > edge.LaneOff - City.LaneWidth / 2 && Nav.S > 40 && Nav.DistToBox > 90)
            options.Add((ScenarioType.CutIn, SetupCutIn));

        // Car ahead that brakes hard.
        if (Enabled(ScenarioType.LeadBrake) && Route.Count > 0 && Nav.DistToBox < 22 && Nav.DistToBox > 5 && speed > 4)
        {
            int nx = NextAfterToward();
            var e2 = nx >= 0 ? City.EdgeBetween(Nav.Toward, nx) : null;
            if (e2 != null && e2.Id != DestEdge && !e2.HasNarrow && !City.Nodes[Nav.Toward].Roundabout && !City.Nodes[nx].Roundabout)
                options.Add((ScenarioType.LeadBrake, () => SetupLeadBrake(Nav.Toward, nx)));
        }
    }

    // ------------------------------------------------------------------ setups

    private List<int> ContinueFrom(int prev, int node, int length = 6)
    {
        var walk = City.RandomWalk(_rng, node, prev, length);
        return walk;
    }

    private bool SpotFree(Vec2 p, double radius = 9)
        => Vehicles.All(v => Vec2.Dist(v.Pos, p) > radius) && Vec2.Dist(Player.Pos, p) > radius;

    private ActiveScenario? SetupCrossCar(Node node, int source, int playerExit)
    {
        var walk = ContinueFrom(source, node.Id);
        if (walk.Count < 2) return null;
        // Avoid driving straight into the player's own approach lane head-on if it is the only option; fine otherwise.
        var nodes = new List<int> { source };
        nodes.AddRange(walk);
        var path = Path.Build(City, nodes);
        var (p0, _) = path.Sample(0);
        if (!SpotFree(p0, 10)) return null;
        var car = AddVehicle(path, 0, VehicleKind.Car, _rng.Next(8), 11, scenario: true);
        car.Speed = 9;
        car.RendezvousNode = node.Id;
        return new ActiveScenario { Node = node.Id, Main = car, ExitNode = playerExit };
    }

    private ActiveScenario? SetupRedRunner(Node node, int source, int playerExit)
    {
        // Straight across the junction, so it crosses the player's path.
        var dIn = (node.Pos - City.Nodes[source].Pos).Normalized;
        int straightOn = node.Edges.Select(id => City.Edges[id]).Where(e => e.Allows(node.Id))
            .Select(e => e.Other(node.Id)).FirstOrDefault(m => Vec2.Dot((City.Nodes[m].Pos - node.Pos).Normalized, dIn) > 0.9, -1);
        if (straightOn < 0) return null;
        var nodes = new List<int> { source, node.Id };
        nodes.AddRange(City.RandomWalk(_rng, straightOn, node.Id, 5));
        if (nodes.Count < 3) return null;
        var path = Path.Build(City, nodes);
        var (p0, _) = path.Sample(0);
        if (!SpotFree(p0, 10)) return null;
        var car = AddVehicle(path, 0, VehicleKind.Car, _rng.Next(8), 14, scenario: true);
        car.Speed = 11;
        car.RendezvousNode = node.Id;
        car.RendezvousLead = 1.6;          // through the box just before the player gets there
        car.ForceRunRedNode = node.Id;
        car.Habits |= Habit.NoSignal;
        return new ActiveScenario { Node = node.Id, Main = car, ExitNode = playerExit };
    }

    private ActiveScenario? SetupJaywalker(Edge e)
    {
        double speed = Math.Max(Player.Speed, 6);
        double ahead = speed * 2.6 + 22;
        double sFrom = Nav.S + ahead;                       // from the node behind us
        if (sFrom > e.Length - City.Nodes[Nav.Toward].Box - 12) return null;
        double sA = Nav.From == e.A ? sFrom : e.Length - sFrom;
        if (e.HasCrosswalk && Math.Abs(sA - e.CrosswalkS) < 25) return null;
        var travel = Nav.TravelDir;
        var center = City.Nodes[e.A].Pos + e.Dir * sA;
        int side = _rng.NextDouble() < 0.75 ? 1 : -1;      // usually from the right, between the parked cars
        var r = travel.Right * side;
        double half = e.Half + 1.0;
        var a = center + r * half; var b = center - r * half;
        if (Pedestrians.Any(p => Vec2.Dist(p.Pos, a) < 4)) return null;
        var ped = new Pedestrian
        {
            Id = NewId(), Edge = e.Id, From = a, To = b, Pos = a, Scenario = true, Jaywalk = true, Reckless = true,
            Color = _rng.Next(6), Outfit = _rng.Next(6), Child = _rng.NextDouble() < 0.25, Heading = (b - a).Normalized,
            Pace = 1.7, BasePace = 1.7,
            // Late enough to surprise, early enough that a driver at a sensible speed stops comfortably.
            TriggerDistance = Math.Max(14, Player.Speed * 2.3 + 8)
        };
        Pedestrians.Add(ped);
        return new ActiveScenario { Edge = e.Id, Ped = ped, Point = center };
    }

    private ActiveScenario? SetupCutIn()
    {
        var e = City.Edges[Nav.Edge];
        var nodes = new List<int> { Nav.From, Nav.Toward };
        int prev = Nav.From, cur = Nav.Toward;
        foreach (var r in Route.Skip(1).Take(4)) { nodes.Add(r); prev = cur; cur = r; }
        nodes.AddRange(City.RandomWalk(_rng, cur, prev, 4).Skip(1));
        if (nodes.Count < 3) return null;
        var path = Path.Build(City, nodes);
        double s = Nav.S - City.Nodes[Nav.From].Box - 30;
        if (s < 0) return null;
        var (p, d) = path.Sample(s);
        var pl = p + d.Right * -City.LaneWidth;
        if (!SpotFree(pl, 9) || !LeftLaneFreeAround(pl, d)) return null;
        var car = AddVehicle(path, s, VehicleKind.Car, _rng.Next(8), 40, scenario: true);
        car.Lateral = car.LateralTarget = -City.LaneWidth;
        car.Speed = Player.Speed + 5;
        car.SpeedFactor = 1.3; car.CruiseFactor = 1.3;
        car.Habits |= Habit.CutsIn;
        car.Bypass = Player;
        car.Place();
        return new ActiveScenario { Edge = e.Id, Main = car };
    }

    private bool LeftLaneFreeAround(Vec2 p, Vec2 d)
        => Vehicles.All(v => Vec2.Dot(v.Heading, d) < 0.5 || Math.Abs(Vec2.Dot(v.Pos - p, d)) > 30 || Math.Abs(Vec2.Dot(v.Pos - p, d.Right)) > 2);

    private ActiveScenario? SetupPedestrian(Edge e)
    {
        var center = City.Nodes[e.A].Pos + e.Dir * e.CrosswalkS;
        if (Pedestrians.Any(p => p.Edge == e.Id && p.State is PedState.Waiting or PedState.Crossing)) return null;
        // Start on the player's right-hand pavement most of the time.
        int toward = Nav.Edge == e.Id ? Nav.Toward : NextAfterToward();
        var travel = toward == e.B ? e.Dir : -e.Dir;
        bool fromPlayersRight = _rng.NextDouble() < 0.7;
        // MakePedestrian's "fromRightSide" is relative to e.Dir.
        bool fromEdgeRight = Vec2.Dot(travel, e.Dir) > 0 ? fromPlayersRight : !fromPlayersRight;
        var ped = MakePedestrian(e, fromEdgeRight, scenario: true);
        ped.TriggerDistance = Math.Max(13, Player.Speed * 2.6 + 6);
        Pedestrians.Add(ped);
        return new ActiveScenario { Edge = e.Id, Ped = ped };
    }

    /// <summary>A car left by a collision (struck at the front, or at the back): stopped, knocked askew, hazards on.</summary>
    private Vehicle Wreck(Path path, double s, bool front)
    {
        var v = AddVehicle(path, s, VehicleKind.Car, _rng.Next(8), 0, scenario: true);
        v.Speed = 0;
        v.StruckTimer = 1e6;   // stays put, hazard lights on
        v.KnockYaw = (_rng.NextDouble() < 0.5 ? -1 : 1) * (0.12 + _rng.NextDouble() * 0.25);
        double along = (front ? 1 : -1) * v.Length / 2;
        v.Damage.Hit(along, (_rng.NextDouble() - 0.5) * 0.8, 10 + _rng.NextDouble() * 5, v.Length, v.Width, 0);
        v.Place();
        return v;
    }

    private ActiveScenario? SetupObstacle(int n, int x, bool mine)
    {
        var e = City.EdgeBetween(n, x)!;
        var nPos = City.Nodes[n].Pos;
        var d = (City.Nodes[x].Pos - nPos).Normalized;
        const double obstacleFromN = 24;

        // Parked, broken-down vehicle with hazard lights.
        Path obsPath; double obsS;
        double bn = City.Nodes[n].Box, bx = City.Nodes[x].Box;
        if (mine) { obsPath = Path.Build(City, new List<int> { n, x }); obsS = obstacleFromN - bn; }
        else { obsPath = Path.Build(City, new List<int> { x, n }); obsS = e.Length - obstacleFromN - bx; }
        var (obsPos, _) = obsPath.Sample(obsS);
        if (!SpotFree(obsPos, 12)) return null;

        // Oncoming car on the same street, timed to meet the player at the obstacle.
        var walk = ContinueFrom(x, n);
        if (walk.Count < 2) return null;
        var nodes = new List<int> { x };
        nodes.AddRange(walk);
        var carPath = Path.Build(City, nodes);
        var (carPos, _) = carPath.Sample(0);
        if (!SpotFree(carPos, 10)) return null;

        // Now and then it is not a breakdown but a little accident: one car has run into the back of another, and both
        // wait there askew, hazard lights on (the same obstacle to go round).
        bool accident = _rng.NextDouble() < 0.4 && SpotFree(obsPath.Sample(obsS + 6.2).pos, 3.5);
        var obstacle = accident ? Wreck(obsPath, obsS, front: true) : AddVehicle(obsPath, obsS, VehicleKind.Parked, 7, 0, scenario: true);
        var other = accident ? Wreck(obsPath, obsS + 6.2, front: false) : null;
        var car = AddVehicle(carPath, 0, VehicleKind.Car, _rng.Next(7), 10, scenario: true);
        car.Speed = 8;
        double obsAlongCar = e.Length - obstacleFromN - bx;
        car.RendezvousS = mine ? obsAlongCar + 2 : obsAlongCar - 9;
        _meetPoint = nPos + d * obstacleFromN;
        return new ActiveScenario { Edge = e.Id, Node = n, ExitNode = x, Main = car, Obstacle = obstacle, Obstacle2 = other };
    }

    private ActiveScenario? SetupEmergency()
    {
        var nodes = new List<int> { Nav.From, Nav.Toward };
        int prev = Nav.From, cur = Nav.Toward;
        foreach (var r in Route.Skip(1)) { nodes.Add(r); prev = cur; cur = r; }
        var tail = City.RandomWalk(_rng, cur, prev, 4);
        nodes.AddRange(tail.Skip(1));
        if (nodes.Count < 3) return null;
        var path = Path.Build(City, nodes);
        double s = Nav.S - City.Nodes[Nav.From].Box - 28;
        if (s < 0) return null;
        var (p, _) = path.Sample(s);
        if (!SpotFree(p, 8)) return null;
        var amb = AddVehicle(path, s, VehicleKind.Ambulance, 0, 16, scenario: true);
        amb.Speed = Math.Max(Player.Speed + 3, 10);
        return new ActiveScenario { Edge = Nav.Edge, Main = amb };
    }

    private ActiveScenario? SetupLeadBrake(int n, int x)
    {
        var nodes = new List<int> { n, x };
        nodes.AddRange(City.RandomWalk(_rng, x, n, 5).Skip(1));
        var path = Path.Build(City, nodes);
        const double s = 26;
        var (p, _) = path.Sample(s);
        if (!SpotFree(p, 12)) return null;
        var car = AddVehicle(path, s, VehicleKind.Car, _rng.Next(8), 11, scenario: true);
        car.Speed = 8;
        car.BrakeTest = BrakeTestState.Following;
        return new ActiveScenario { Edge = City.EdgeBetween(n, x)!.Id, Main = car };
    }

    // ------------------------------------------------------------------ countryside, motorway and mountain

    private void AddCountryOptions(List<(ScenarioType, Func<ActiveScenario?>)> options)
    {
        var edge = City.Edges[Nav.Edge];
        double speed = Player.Speed;
        bool rural = edge.Zone == Zone.Rural && !edge.Slip;

        // A tractor, a donkey cart or (on the motorway) a slow lorry ahead.
        if (Enabled(ScenarioType.SlowVehicle) && (rural && Drill?.Place != DrillPlace.Motorway || edge.Zone == Zone.Motorway) && speed > 7 && Route.Count >= 2)
            options.Add((ScenarioType.SlowVehicle, SetupSlowVehicle));

        // A herd of sheep crossing the country road (in the drill, also for a learner who stays behind a donkey cart).
        if (Enabled(ScenarioType.Animals) && rural && speed > (Drill != null ? 3 : 5) && !edge.HasNarrow)
            options.Add((ScenarioType.Animals, SetupAnimals));

        // Meeting a lorry at a single-lane section on the mountain road.
        if (edge.Zone == Zone.Mountain || (Route.Count > 0 && NextAfterToward() >= 0 && City.EdgeBetween(Nav.Toward, NextAfterToward()) is { Zone: Zone.Mountain }))
        {
            var (ne, from, ahead) = NextNarrowAhead();
            if (ne != null && ahead is > 45 and < 150)
            {
                bool priority = ne.PriorityFrom == from;
                var t = priority ? ScenarioType.NarrowUphill : ScenarioType.NarrowDownhill;
                if (Enabled(t)) options.Add((t, () => SetupNarrow(ne, from, ahead)));
            }
        }
    }

    /// <summary>The next single-lane section on the player's route: its edge, the node we enter it from, and how far it is.</summary>
    private (Edge? edge, int from, double ahead) NextNarrowAhead()
    {
        var e = City.Edges[Nav.Edge];
        if (e.HasNarrow)
        {
            double n0 = Nav.From == e.A ? e.Narrow0 : e.Length - e.Narrow1;
            if (n0 - Nav.S > 0) return (e, Nav.From, n0 - Nav.S);
        }
        int nx = NextAfterToward();
        var e2 = nx >= 0 ? City.EdgeBetween(Nav.Toward, nx) : null;
        if (e2 != null && e2.HasNarrow)
        {
            double n0 = Nav.Toward == e2.A ? e2.Narrow0 : e2.Length - e2.Narrow1;
            return (e2, Nav.Toward, Nav.DistToBox + City.Nodes[Nav.Toward].Box + n0);
        }
        return (null, -1, 0);
    }

    private ActiveScenario? SetupRoundabout(Node node)
    {
        // A car from the approach just before ours (on our left), timed to be on the ring as we arrive.
        double thMe = (City.Nodes[Nav.From].Pos - node.Pos).Angle;
        int source = -1; double best = 99;
        foreach (var id in node.Edges)
        {
            var e = City.Edges[id]; int m = e.Other(node.Id);
            if (m == Nav.From || !e.Allows(m)) continue;
            double up = ((City.Nodes[m].Pos - node.Pos).Angle - thMe + 4 * Math.PI) % (2 * Math.PI);
            if (up < best) { best = up; source = m; }
        }
        if (source < 0) return null;
        var exits = node.Edges.Select(id => City.Edges[id]).Where(e => e.Allows(node.Id))
            .Select(e => e.Other(node.Id)).Where(m => m != source && m != Nav.From).ToList();
        if (exits.Count == 0) return null;
        int exit = exits[_rng.Next(exits.Count)];
        var nodes = new List<int> { source, node.Id };
        nodes.AddRange(City.RandomWalk(_rng, exit, node.Id, 5));
        if (nodes.Count < 3) return null;
        var path = Path.Build(City, nodes);
        if (!SpotFree(path.Sample(0).pos, 10)) return null;
        var car = AddVehicle(path, 0, VehicleKind.Car, _rng.Next(8), 11, scenario: true);
        car.Speed = 8;
        car.RendezvousNode = node.Id;
        return new ActiveScenario { Node = node.Id, Main = car, ExitNode = NextAfterToward() };
    }

    private ActiveScenario? SetupSlowVehicle()
    {
        var edge = City.Edges[Nav.Edge];
        var nodes = new List<int> { Nav.From };
        nodes.AddRange(Route);
        var kind = edge.Zone == Zone.Motorway ? VehicleKind.Truck : _rng.NextDouble() < 0.3 ? VehicleKind.Cart : VehicleKind.Tractor;
        var allowed = AllowedFor(kind);
        // Stop where this kind may not go (a tractor does not take the motorway or drive into town).
        int keep = 1;
        while (keep < nodes.Count && City.EdgeBetween(nodes[keep - 1], nodes[keep]) is { } e && allowed(e)) keep++;
        nodes = nodes.Take(keep).ToList();
        if (nodes.Count < 2) return null;
        if (nodes.Count < 4)
        {
            var tail = City.RandomWalk(_rng, nodes[^1], nodes.Count >= 2 ? nodes[^2] : -1, 4, allowed);
            nodes.AddRange(tail.Skip(1));
        }
        if (nodes.Count < 2) return null;
        var path = Path.Build(City, nodes);
        double s = Nav.S - City.Nodes[Nav.From].Box + (edge.Zone == Zone.Motorway ? 110 : 80);
        if (s > path.Length - 40) return null;
        var (p, _) = path.Sample(s);
        if (!SpotFree(p, 14)) return null;
        double cruise = kind switch { VehicleKind.Truck => 21, VehicleKind.Cart => 3.6, _ => 7 };
        var v = AddVehicle(path, s, kind, _rng.Next(8), cruise, scenario: true);
        v.Speed = cruise;
        return new ActiveScenario { Edge = Nav.Edge, Main = v };
    }

    private ActiveScenario? SetupAnimals()
    {
        // Crossing point ~90 m ahead on this or the next country road, clear of junctions.
        var e = City.Edges[Nav.Edge];
        double ahead = 90;
        Edge? ce = null; int from = -1; double at = 0;
        double toEnd = e.Length - City.Nodes[Nav.Toward].Box - Nav.S;
        if (toEnd > ahead + 12) { ce = e; from = Nav.From; at = Nav.S + ahead; }
        else
        {
            int nx = NextAfterToward();
            var e2 = nx >= 0 ? City.EdgeBetween(Nav.Toward, nx) : null;
            double sOn = ahead - Nav.DistToBox - City.Nodes[Nav.Toward].Box;
            if (e2 == null || e2.Zone != Zone.Rural || e2.Slip || e2.HasNarrow || sOn < City.Nodes[Nav.Toward].Box + 12 || sOn > e2.Length - 16) return null;
            ce = e2; from = Nav.Toward; at = sOn;
        }
        var a = City.Nodes[from].Pos;
        var dir = (City.Nodes[ce.Other(from)].Pos - a).Normalized;
        var center = a + dir * at;
        int side = _rng.Next(2) == 0 ? 1 : -1;
        var r = dir.Right * side;
        var herd = new List<Pedestrian>();
        int count = 6 + _rng.Next(4);
        for (int k = 0; k <= count; k++)
        {
            bool shepherd = k == count;
            double along = (_rng.NextDouble() - 0.5) * 7, startOut = ce.Half + 2 + _rng.NextDouble() * 3;
            var pFrom = center + dir * along + r * startOut;
            var pTo = center + dir * (along + (_rng.NextDouble() - 0.5) * 3) - r * (ce.Half + 3 + _rng.NextDouble() * 3);
            var ped = new Pedestrian
            {
                Id = NewId(), Edge = ce.Id, From = pFrom, To = pTo, Pos = pFrom, Scenario = true, Animal = true,
                Outfit = shepherd ? 1 : 6, Color = _rng.Next(6), Pace = shepherd ? 0.9 : 0.7 + _rng.NextDouble() * 0.5,
                Heading = (pTo - pFrom).Normalized, TriggerDistance = 85 - k * 3 - _rng.NextDouble() * 3
            };
            herd.Add(ped);
            Pedestrians.Add(ped);
        }
        return new ActiveScenario { Edge = ce.Id, Herd = herd, Point = center };
    }

    private ActiveScenario? SetupNarrow(Edge ne, int from, double ahead)
    {
        int far = ne.Other(from);
        // The lorry comes from beyond the far end: start up to two blocks further back, so there is room to time it.
        int Beyond(int node, int notTo) => City.Nodes[node].Edges.Select(id => City.Edges[id].Other(node)).FirstOrDefault(m => m != notTo && !City.NoWay(notTo, node, m), -1);
        int farPrev = Beyond(far, from), farPrev2 = farPrev >= 0 ? Beyond(farPrev, far) : -1;
        var nodes = new List<int>();
        if (farPrev2 >= 0 && farPrev2 != from) nodes.Add(farPrev2);
        if (farPrev >= 0) nodes.Add(farPrev);
        nodes.Add(far); nodes.Add(from);
        nodes.AddRange(City.RandomWalk(_rng, from, far, 4).Skip(1));
        var path = Path.Build(City, nodes);
        var nw = path.Narrows.FirstOrDefault(x => x.Edge == ne.Id);
        if (nw == null) return null;
        bool lorryUphill = ne.PriorityFrom == far;
        double lorrySpeed = lorryUphill ? 6.5 : 8.5;
        double tPlayer = ahead / Math.Max(Player.Speed, 6);
        // Arrive at its end of the section a little before the player does.
        double sStart = nw.EnterS - lorrySpeed * tPlayer * 0.85;
        if (sStart < 0) sStart = 0;
        var (p, _) = path.Sample(sStart);
        if (!SpotFree(p, 14)) return null;
        var lorry = AddVehicle(path, sStart, VehicleKind.Truck, _rng.Next(8), 12, scenario: true);
        lorry.Speed = lorrySpeed;
        return new ActiveScenario { Edge = ne.Id, Node = from, ExitNode = far, Main = lorry };
    }

    // ------------------------------------------------------------------ resolution

    private bool FaultSince(ActiveScenario sc, params string[] codes)
        => Events.Skip(sc.EventsAtStart).Any(e => e.Severity >= Severity.Minor && codes.Any(c => e.Code.StartsWith(c)));

    private void UpdateScenario(double dt)
    {
        var sc = _scenario!;
        bool done = Time - sc.Start > 60;
        switch (sc.Type)
        {
            case ScenarioType.CrossStop:
            case ScenarioType.CrossYield:
            case ScenarioType.PriorityRight:
            case ScenarioType.FromLeft:
            case ScenarioType.MinorWaits:
            case ScenarioType.LightCross:
                if (Nav.InNode < 0 && Nav.Toward != sc.Node)
                {
                    done = true;
                    if (sc.Type is ScenarioType.FromLeft or ScenarioType.MinorWaits && !FaultSince(sc, "hesitation", "box", "collision"))
                        Pass("priority-taken", "Used your priority",
                            sc.Type == ScenarioType.FromLeft
                                ? "The car came from your LEFT, so you had priority (priorité à droite) and it had to wait for you."
                                : "You were on the main road; the driver on the side road had to stop and wait for you.",
                            "priorities");
                }
                break;

            case ScenarioType.Pedestrian:
                if (sc.Ped!.State == PedState.Done || sc.Ped.Pos == default)
                {
                    done = true;
                    if (!FaultSince(sc, "pedestrian", "hit-ped"))
                        Pass("pedestrian", "Gave way to the pedestrian", "You stopped and let the pedestrian cross the zebra crossing.", "vulnerable");
                }
                break;

            case ScenarioType.ObstacleMine:
            case ScenarioType.ObstacleTheirs:
            {
                bool passedObstacle = sc.Obstacle != null && Nav.Edge == sc.Edge && Nav.Toward == sc.ExitNode && Nav.S > 24 + 10;
                bool leftArea = Nav.Edge >= 0 && Nav.InNode < 0 && Nav.Edge != sc.Edge && Nav.Toward != sc.Node;
                // Hesitation when the obstacle is on the other side.
                if (sc.Type == ScenarioType.ObstacleTheirs && Nav.Edge == sc.Edge && Nav.Toward == sc.ExitNode
                    && Math.Abs(Player.Speed) < 0.3 && sc.Main is { Speed: < 0.3 })
                {
                    sc.Hesitation += dt;
                    if (sc.Hesitation > 5 && sc.Hesitation < 100)
                    {
                        sc.Hesitation = 1000;
                        Fault("hesitation", Severity.Minor, "Hesitation: the road was yours",
                            "The obstacle was on the ONCOMING side, so the other driver had to wait for you. Keep going at a moderate speed.",
                            "sharing", 10);
                    }
                }
                if (passedObstacle)
                {
                    done = true;
                    if (!FaultSince(sc, "oncoming", "collision", "hesitation"))
                    {
                        if (sc.Type == ScenarioType.ObstacleMine)
                            Pass("obstacle", "Waited for oncoming traffic",
                                "The obstacle was on YOUR side, so the free lane belonged to the oncoming car. You let it pass first.", "sharing");
                        else
                            Pass("obstacle", "Kept your priority past the obstacle",
                                "The obstacle was on the other side, so the oncoming driver had to wait for you.", "sharing");
                    }
                }
                else if (leftArea) done = true;
                break;
            }

            case ScenarioType.Emergency:
                if (sc.Main == null || sc.Main.Done || !Vehicles.Contains(sc.Main)) done = true;
                else if (Vec2.Dot(sc.Main.Pos - Player.Pos, Player.Heading) > 20) done = true;
                break;

            case ScenarioType.Roundabout:
                if (Nav.InNode < 0 && Nav.Toward != sc.Node) done = true;
                break;

            case ScenarioType.SlowVehicle:
                if (sc.Main == null || sc.Main.Done || !Vehicles.Contains(sc.Main)) done = true;
                else if (Vec2.Dot(sc.Main.Pos - Player.Pos, Player.Heading) < -25) done = true;
                else if (Time - sc.Start > 50 && Vec2.Dist(sc.Main.Pos, Player.Pos) > 120) done = true;
                break;

            case ScenarioType.Animals:
            {
                bool allGone = sc.Herd.All(p => p.State == PedState.Done);
                bool passed = Vec2.Dot(sc.Point - Player.Pos, Player.Heading) < -15;
                if (allGone || passed || Vec2.Dist(sc.Point, Player.Pos) > 200)
                {
                    done = true;
                    if (passed && !FaultSince(sc, "animals", "hit-ped", "horn"))
                        Pass("animals", "Slowed down for the herd", "You slowed down and let the animals cross, without using the horn.", "vulnerable");
                    foreach (var p in sc.Herd) if (p.State != PedState.Crossing) p.State = PedState.Done;
                }
                break;
            }

            case ScenarioType.NarrowUphill:
            case ScenarioType.NarrowDownhill:
            {
                var e = City.Edges[sc.Edge];
                bool through = Nav.Edge == sc.Edge && Nav.Toward == sc.ExitNode
                               && Nav.S > (sc.Node == e.A ? e.Narrow1 : e.Length - e.Narrow0) + 3;
                bool left = Nav.Edge >= 0 && Nav.Edge != sc.Edge && Nav.InNode < 0 && Nav.From != sc.Node && Nav.Toward != sc.Node;
                if (through || left || sc.Main == null || sc.Main.Done) done = true;
                break;
            }

            case ScenarioType.RedRunner:
                if (Nav.InNode < 0 && Nav.Toward != sc.Node)
                {
                    done = true;
                    if (!FaultSince(sc, "collision", "box"))
                        Pass("red-runner", "Watched out for a red-light runner",
                            "A driver from the side street went through on red. Even on green, a glance left and right before the junction lets you react in time.",
                            "priorities");
                }
                break;

            case ScenarioType.Jaywalker:
            {
                bool passed = Vec2.Dot(sc.Point - Player.Pos, Player.Heading) < -6;
                if (sc.Ped!.State == PedState.Done || passed || Vec2.Dist(sc.Point, Player.Pos) > 160)
                {
                    done = true;
                    if (sc.Ped.State != PedState.Waiting && !FaultSince(sc, "pedestrian", "hit-ped"))
                        Pass("jaywalker", "Stopped for the pedestrian who stepped out",
                            "Someone crossed between the parked cars, away from any crossing, and your speed let you stop or avoid them safely.",
                            "vulnerable");
                    if (sc.Ped.State == PedState.Waiting) sc.Ped.State = PedState.Done;
                }
                break;
            }

            case ScenarioType.CutIn:
                if (sc.Main == null || sc.Main.Done || !Vehicles.Contains(sc.Main) || Time - sc.Start > 30) done = true;
                else if (sc.Main.Bypass == null && Vec2.Dot(sc.Main.Pos - Player.Pos, Player.Heading) > 14)
                {
                    done = true;
                    if (!FaultSince(sc, "collision"))
                        Pass("cut-in-calm", "Let the driver who cut in go",
                            "A driver cut in close in front of you: you eased off and rebuilt your safety gap instead of braking hard or chasing them.",
                            "sharing");
                }
                break;

            case ScenarioType.LeadBrake:
                if (sc.Main == null || sc.Main.Done || sc.Main.BrakeTest == BrakeTestState.Done)
                {
                    done = true;
                    if (sc.Main != null && sc.Main.BrakeTest == BrakeTestState.Done && !FaultSince(sc, $"collision-{sc.Main.Id}"))
                        Pass("distance", "Kept a safe distance",
                            "The car ahead braked hard and you had enough room to stop safely.", "speed");
                }
                break;
        }

        if (sc.Type >= ScenarioType.Breakdown) done = UpdateMoreScenario(sc);

        // Keep the pedestrian trigger in step with the player's speed.
        if (sc.Ped is { State: PedState.Waiting }) sc.Ped.TriggerDistance = Math.Max(13, Player.Speed * 2.6 + 6);

        if (done)
        {
            _scenario = null;
            _cooldownUntil = Time + 4;
            OnScenarioDone(sc);
            if (sc.Main != null) { sc.Main.RendezvousNode = -1; sc.Main.RendezvousS = double.NaN; sc.Main.ForceRunRedNode = -1; }
        }
    }
}
