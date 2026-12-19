namespace ElDriving.Sim;

/// <summary>
/// Cyclists in the painted cycle lanes (Art. 112), and the learner who turns right across one (Art. 40): a vehicle
/// turning right gives way to the cyclist going straight on beside it or coming up behind it.
/// </summary>
public sealed partial class Simulation
{
    private double _cyclistTimer;
    private Random? _addedRng;
    /// <summary>The cyclists, the groups on foot and the breakdown draw from their own sequence: the rest of a drive on a
    /// given seed (traffic, pedestrians, staged situations) plays out as it did before they existed.</summary>
    private Random AddedRng => _addedRng ??= new Random(Config.Seed * 7919 + 17);
    private int _cyclistJudgedAt = -1, _cyclistWaitNode = -1;

    /// <summary>A cyclist's place across the road: in the cycle lane, else close to the right-hand kerb.</summary>
    private double CycleLateral(Vehicle v)
    {
        var span = v.Path.SpanAt(v.S);
        if (span == null) return v.LateralTarget;
        var e = City.Edges[span.Edge];
        double want = e.CycleLane ? (Edge.CycleLaneEdge + e.Half) / 2 : e.Half - 0.9;
        return Math.Max(0, want - e.DriveOff);
    }

    /// <summary>A few cyclists in the cycle lanes near the learner (town drives).</summary>
    private void MaintainCyclists(double dt)
    {
        _cyclistTimer += dt;
        if (_cyclistTimer < 1.5 || Situation != null) return;
        _cyclistTimer = 0;
        int count = Vehicles.Count(v => v.Kind == VehicleKind.Bicycle && !v.IsScenario);
        if (count >= 3 || Precip > 0.3 || Darkness > 0.8) return;
        var lanes = NearEdges().Where(e => e.CycleLane).ToList();
        if (lanes.Count == 0) return;
        var e = lanes[AddedRng.Next(lanes.Count)];
        SpawnCyclist(e, e.OneWay < 0 ? e.B : e.A, -1, scenario: false);
    }

    /// <summary>A cyclist on edge e from node <paramref name="from"/>, at <paramref name="s"/> m along (random if negative).</summary>
    private Vehicle? SpawnCyclist(Edge e, int from, double s, bool scenario, int straightAfter = -1, double cruise = 99)
    {
        int to = e.Other(from);
        var allowed = AllowedFor(VehicleKind.Bicycle);
        var nodes = new List<int> { from, to };
        int walkFrom = to, walkPrev = from;
        if (straightAfter >= 0) { nodes.Add(straightAfter); walkPrev = to; walkFrom = straightAfter; }
        var walk = City.RandomWalk(AddedRng, walkFrom, walkPrev, 8, allowed);
        if (walk.Count < 1) return null;
        nodes.AddRange(walk.SkipWhile(n => n == walkFrom));
        if (nodes.Count < 3) return null;
        var path = Path.Build(City, nodes);
        double room = Math.Max(1, e.Length - City.Nodes[e.A].Box - City.Nodes[e.B].Box - 4);
        if (s < 0)
        {
            s = City.Nodes[from].Box + AddedRng.NextDouble() * room;
            var (pos, _) = path.Sample(s);
            double d = Vec2.Dist(pos, Player.Pos);
            if (d < 60 || d > 260) return null;
            if (Vehicles.Any(o => Vec2.Dist(o.Pos, pos) < 8)) return null;
        }
        var v = AddVehicle(path, Math.Max(0.5, s), VehicleKind.Bicycle, AddedRng.Next(8), cruise, scenario, AddedRng);
        v.Speed = Math.Min(v.Cruise, 4.5);
        v.Lateral = v.LateralTarget = CycleLateral(v);
        return v;
    }

    /// <summary>Turning right across a cyclist who is going straight on beside or behind the learner.</summary>
    private void JudgeCyclistsOnTurn()
    {
        if (Nav.InNode >= 0 || Nav.Edge < 0 || !NextTurnIsRight()) return;
        var hd = Player.Heading;
        Vehicle? beside = null;
        foreach (var v in Vehicles)
        {
            if (v.Kind is not (VehicleKind.Bicycle or VehicleKind.Scooter or VehicleKind.Motorcycle) || v.Speed < 1.2) continue;
            if (Vec2.Dot(v.Heading, hd) < 0.8) continue;
            var rel = v.Pos - Player.Pos;
            double along = Vec2.Dot(rel, hd), right = Vec2.Dot(rel, hd.Right);
            if (along > -18 && along < 3 && right > 0.6 && right < 4.5) { beside = v; break; }
        }
        if (beside != null && Nav.DistToBox < 12 && Player.Speed < 1) _cyclistWaitNode = Nav.Toward;
        if (Nav.DistToBox > 2 || _cyclistJudgedAt == Nav.Toward) return;
        _cyclistJudgedAt = Nav.Toward;
        if (beside != null && Player.Speed > 1)
        {
            string who = beside.Kind == VehicleKind.Bicycle ? "cyclist" : "rider";
            Fault("cyclist", Severity.Serious, $"Turned right across a {who} going straight on",
                "Before turning right, check the right mirror and over your shoulder: a cyclist in the cycle lane, or a rider by the kerb, going straight on has priority. Let them pass, then turn behind them.",
                "vulnerable", 15);
        }
        else if (_cyclistWaitNode == Nav.Toward)
            Pass("cyclist", "Let the cyclist go before turning right", "You waited for the cyclist going straight on beside you, then turned behind them.", "vulnerable");
    }

    // ------------------------------------------------------------------ scenario: a cyclist comes up on the right

    private ActiveScenario? SetupCyclist()
    {
        var e = City.Edges[Nav.Edge];
        var toward = City.Nodes[Nav.Toward];
        // Straight on beyond the junction, so the cyclist is not turning too.
        int straight = toward.Edges.Select(id => City.Edges[id].Other(toward.Id))
            .FirstOrDefault(m => m != Nav.From && Vec2.Dot((City.Nodes[m].Pos - toward.Pos).Normalized, Nav.TravelDir) > 0.9
                                 && City.EdgeBetween(toward.Id, m) is { } eo && eo.Allows(toward.Id), -1);
        if (straight < 0) return null;
        double back = 12, dist = Nav.DistToBox + back;
        double t = Nav.DistToBox / Math.Max(Player.Speed, 5) + 2.5;
        double cruise = Math.Clamp(dist / t, 4, 7.5);
        // The path's s runs from the node we came from.
        double s = Nav.S - back;
        if (s < City.Nodes[Nav.From].Box + 2) return null;
        var v = SpawnCyclist(e, Nav.From, s, scenario: true, straightAfter: straight, cruise: cruise);
        if (v == null) return null;
        v.Speed = cruise;
        return new ActiveScenario { Node = toward.Id, Main = v };
    }
}

/// <summary>The scenarios added with the breakdown, the cyclists and the groups of pedestrians.</summary>
public sealed partial class Simulation
{
    private void AddMoreOptions(List<(ScenarioType, Func<ActiveScenario?>)> options)
    {
        var e = City.Edges[Nav.Edge];
        double speed = Player.Speed;
        int Count(ScenarioType t) => ScenarioCounts.TryGetValue(t, out var c) ? c : 0;

        // The engine dies on a straight stretch with room to coast in: in a drill whenever it fits, on a free drive once, late, and rarely.
        if (Enabled(ScenarioType.Breakdown) && !Player.EngineFailed && !Player.Disabled && speed > 8 && e.Structure == Structure.None
            && !e.HasNarrow && Nav.DistToBox > (Drill != null ? 35 : 140) && Nav.S > 20 && !City.LevelCrossing(e) && !Player.Profile.TwoWheeler
            && (Drill != null ? Time > 25 : Time > 420 && Count(ScenarioType.Breakdown) == 0 && AddedRng.NextDouble() < 0.02))
            options.Add((ScenarioType.Breakdown, () => { BreakDown(); return new ActiveScenario { Edge = e.Id, Point = Player.Pos }; }));

        // A cyclist comes up the cycle lane as the learner is about to turn right.
        if (Enabled(ScenarioType.Cyclist) && e.CycleLane && NextTurnIsRight() && Nav.DistToBox > 35 && Nav.DistToBox < 75)
            options.Add((ScenarioType.Cyclist, SetupCyclist));

        // A group walking along the verge of a country road, towards the learner.
        if (Enabled(ScenarioType.PedestrianGroup) && e.Zone == Zone.Rural && !e.Slip && e.Structure == Structure.None && !e.HasNarrow
            && speed > 8 && e.Length - City.Nodes[Nav.Toward].Box - Nav.S > 150)
            options.Add((ScenarioType.PedestrianGroup, SetupPedestrianGroup));
    }

    private ActiveScenario? SetupPedestrianGroup()
    {
        var e = City.Edges[Nav.Edge];
        var dir = Nav.TravelDir; var a = City.Nodes[Nav.From].Pos;
        double at = Nav.S + 120;
        var group = new List<Pedestrian>();
        int n = 4 + AddedRng.Next(3);
        for (int k = 0; k < n; k++)
        {
            double along = at + k * 1.4 + AddedRng.NextDouble() * 0.8, lat = e.Half + 0.3 + (k % 2) * 0.7;
            var pFrom = a + dir * along + dir.Right * lat;
            var pTo = pFrom - dir * 140;
            var ped = new Pedestrian
            {
                Id = NewId(), Edge = e.Id, From = pFrom, To = pTo, Pos = pFrom, Scenario = true, State = PedState.Crossing,
                Outfit = AddedRng.Next(6) == 0 ? 5 : AddedRng.Next(5), Color = AddedRng.Next(6), Pace = 1.15, BasePace = 1.15, Child = k > 2 && AddedRng.Next(3) == 0,
                Heading = -dir, TriggerDistance = 999
            };
            group.Add(ped);
            Pedestrians.Add(ped);
        }
        return new ActiveScenario { Edge = e.Id, Herd = group, Point = a + dir * at };
    }

    /// <summary>Resolution of the scenarios above: true when it is over.</summary>
    private bool UpdateMoreScenario(ActiveScenario sc)
    {
        switch (sc.Type)
        {
            case ScenarioType.Breakdown:
                // Over once the learner has driven on, after the repair (or gives up after five minutes).
                if (!Player.EngineFailed && Player.Speed > 3 && Vec2.Dist(sc.Point, Player.Pos) > 80 && Triangle == null) return true;
                return Time - sc.Start > 300;
            case ScenarioType.Cyclist:
                if (sc.Main == null || sc.Main.Done || !Vehicles.Contains(sc.Main)) return true;
                return Nav.InNode < 0 && Nav.Toward != sc.Node || Time - sc.Start > 45;
            case ScenarioType.PedestrianGroup:
            {
                // Its centre moves with the walkers.
                var alive = sc.Herd.Where(p => p.State != PedState.Done).ToList();
                if (alive.Count == 0 || Time - sc.Start > 90) return true;
                var c = alive[0].Pos;
                bool passed = Vec2.Dot(c - Player.Pos, Player.Heading) < -15;
                if (passed || Vec2.Dist(c, Player.Pos) > 260)
                {
                    foreach (var p in sc.Herd) p.State = PedState.Done;
                    return true;
                }
                return false;
            }
            case ScenarioType.GrandTaxi:
                return UpdateGrandTaxiScenario(sc);
        }
        return true;
    }
}
