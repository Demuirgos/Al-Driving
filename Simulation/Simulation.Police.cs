namespace ElDriving.Sim;

/// <summary>
/// The police on a free drive: a patrol car in the traffic, now and then a checkpoint beside the road with an officer on foot,
/// and officers directing busy town junctions, whose signals replace the lights and signs.
/// They see what the learner does close to them. A serious fault in their sight, or a routine check, ends with an order to pull
/// over: signal right, stop at the edge of the road, and the matter is settled in a few seconds. Driving on is eliminatory.
/// </summary>
public sealed partial class Simulation
{
    private enum PoliceOrderKind { None, Offence, Papers }

    private PoliceOrderKind _policeOrder;
    private string _policeReason = "";
    private double _policeOrderDist, _policeStill;
    private double _nextPatrolAt = 12, _nextCheckpointAt = 45, _policeQuietUntil;
    private bool _checkpointWaves;
    private Vehicle? _patrol;        // the car whose lights are flashing for us
    private Vehicle? _checkpoint;    // the police car standing at a checkpoint
    private Pedestrian? _checkpointOfficer;

    /// <summary>Only on a free drive: drills and guided situations stage their own.</summary>
    private bool PoliceAbout => Drill == null && Situation == null && Config.Cruise == null;

    /// <summary>The police have told the learner to pull over (for the HUD).</summary>
    public bool PoliceOrder => _policeOrder != PoliceOrderKind.None;

    /// <summary>Standing still on the orders of the police, or only just told to go on: nobody is blamed for where they stand.</summary>
    private bool HeldByPolice => PoliceOrder || Time < _policeQuietUntil - 33;

    /// <summary>What an officer who sees it would stop you for.</summary>
    private static bool PoliceCare(string code) => code is "speeding" or "red-light" or "officer" or "stop" or "yield" or "priority-right" or "one-way"
        or "wrong-side" or "line" or "oncoming" or "pedestrian" or "overtake" or "overtake-crossing" or "undertake" or "box" or "sidewalk"
        or "seatbelt" or "helmet" or "no-lights" or "lights" or "motorway-uturn" or "emergency-lane" or "reverse-road" or "tailgating" or "close-pass";

    /// <summary>Is it time for a patrol car among the traffic about to be added?</summary>
    private bool PatrolDue()
    {
        if (!PoliceAbout || Time < _nextPatrolAt) return false;
        foreach (var v in Vehicles) if (v.Kind == VehicleKind.Police && !v.Stationed) return false;
        return true;
    }

    private void UpdatePolice(double dt)
    {
        if (!PoliceAbout) return;
        UpdateCheckpoint();
        UpdateTrafficOfficer(dt);
        if (_policeOrder == PoliceOrderKind.None)
        {
            if (_checkpointOfficer != null) AttendDriver(_checkpointOfficer, dt, false);   // back to his post
            WatchForOffences();
            return;
        }

        // Stopped where we were told to: out of the way on the right, or at least standing still with the right indicator on; in the end the officer walks over to wherever we are.
        bool still = Math.Abs(Player.Speed) < 0.3 && Nav.InNode < 0;
        _policeStill = still ? _policeStill + dt : 0;
        double gap = Nav.Edge >= 0 ? City.Edges[Nav.Edge].Half - (Math.Abs(Nav.LatOwn) + Player.Width / 2) : 0;
        bool atEdge = gap < 0.8 || Nav.Surface != Surface.Road;
        bool settled = _policeStill > 3 && (atEdge || _policeStill > 6 && Player.Signal == 1 || _policeStill > 12);
        if (_checkpointOfficer is { } cop && ReferenceEquals(_patrol, _checkpoint))
        {
            // An officer on foot comes to the window, salutes and looks at the papers: it is over when he waves us on.
            bool called = _visit != VisitStep.AtPost ? Math.Abs(Player.Speed) < 1
                : (_policeStill > 0.8 && atEdge || _policeStill > 3) && Vec2.Dist(cop.Pos, Player.Pos) < 30 && BesideWindow() != null;
            AttendDriver(cop, dt, called);
            if (_visit != VisitStep.AtPost) settled = _visit == VisitStep.SendingOff || Time - _visitAt > 25;   // (or he cannot get here)
        }
        else if (_checkpointOfficer != null) AttendDriver(_checkpointOfficer, dt, false);
        if (settled)
        {
            if (!atEdge)
                Fault("police-lane", Severity.Minor, "Stopped in the traffic lane",
                    "Stop on the right, out of the lane, where he shows you. In the lane you put yourself and the gendarme in the way of the traffic.", "parking", 30);
            if (_policeOrder == PoliceOrderKind.Papers)
                Pass("police-papers", "Police check: papers in order",
                    "Licence, registration, insurance and technical inspection: keep them in the car and show them when asked. Signal left and check your mirrors before you move off.", "basics");
            else
            {
                AddEvent(new DriveEvent(Time, Severity.Info, "police-ticket", "Fined by the police", _policeReason, "basics"));
                Pass("police-stop", "Stopped for the police", "You pulled over when told to. Signal left and check your mirrors before you move off.", "basics");
            }
            EndPoliceOrder();
            return;
        }
        double far = CurrentZone == Zone.Motorway ? 900 : 450;
        if (DistanceDriven - _policeOrderDist > far)
        {
            Fault("police-refused", Severity.Eliminatory, "Did not stop for the police",
                "When the police signal you to stop, indicate right and pull over at the first safe place. Driving on is a serious offence.", "basics", 60);
            EndPoliceOrder();
        }
    }

    private void OrderToStop(PoliceOrderKind kind, string reason, Vehicle? car)
    {
        _policeOrder = kind;
        _policeReason = reason;
        _policeOrderDist = DistanceDriven;
        _policeStill = 0;
        _patrol = car;
        if (car != null) car.Lightbar = true;
        AddEvent(new DriveEvent(Time, Severity.Info, "police-order", "Police: pull over",
            "Indicate right, slow down and stop at the edge of the road, at the first safe place.", "basics"));
    }

    private void EndPoliceOrder()
    {
        if (_patrol != null) { _patrol.Lightbar = false; if (!_patrol.Stationed) _patrol.Hazard = false; }
        _patrol = null;
        _policeOrder = PoliceOrderKind.None;
        _policeQuietUntil = Time + 45;
        _postPose = OfficerAtRest;
    }

    // ---- an officer on foot sees to the learner

    private enum VisitStep { AtPost, Coming, Greeting, Reading, SendingOff }

    private VisitStep _visit;
    private double _visitAt;             // since when
    private Vec2 _post, _postFacing;     // where he stands when nobody needs him, and which way he looks
    private int _postPose = OfficerAtRest;

    /// <summary>Puts an officer on foot at his post beside the road.</summary>
    private Pedestrian PostOfficer(Vec2 at, Vec2 facing, int pose)
    {
        (_post, _postFacing, _postPose, _visit, _visitAt) = (at, facing, pose, VisitStep.AtPost, Time);
        return _checkpointOfficer = Officer(at, facing, pose);
    }

    /// <summary>Beside the window on the side away from the traffic, if somebody can stand there.</summary>
    private Vec2? BesideWindow()
    {
        var at = Player.Pos + Player.Heading * 0.35 + Player.Heading.Right * (Player.Width / 2 + 0.6);
        if (City.Locate(at).Surface == Surface.Building || City.ParkedNear(at, 4).Any(c => InCar(at, c.Pos, Vec2.FromAngle(c.Angle), 4.4, 1.8, 0.3))) return null;
        return at;
    }

    private static bool InCar(Vec2 p, Vec2 car, Vec2 heading, double length, double width, double room)
        => Math.Abs(Vec2.Dot(p - car, heading)) < length / 2 + room && Math.Abs(Vec2.Dot(p - car, heading.Right)) < width / 2 + room;

    /// <summary>
    /// The officer walks to the window, salutes, reads the papers and waves the learner on; then he goes back to his post.
    /// Not <paramref name="called"/> (any more): he stays there, or goes back.
    /// </summary>
    private void AttendDriver(Pedestrian p, double dt, bool called)
    {
        double since = Time - _visitAt;
        void Next(VisitStep step) { _visit = step; _visitAt = Time; }
        if (_visit == VisitStep.AtPost ? called : !called && _visit != VisitStep.SendingOff) Next(called ? VisitStep.Coming : VisitStep.AtPost);
        var window = BesideWindow() ?? p.Pos;
        var toCar = -Player.Heading.Right;
        switch (_visit)
        {
            case VisitStep.AtPost:
                p.Outfit = OfficerGoes(p, _post, dt) ? _postPose : OfficerAtRest;
                if (p.Outfit == _postPose) TurnTo(p, _postFacing, dt * 0.6);
                break;
            case VisitStep.Coming:
                p.Outfit = OfficerAtRest;
                if (OfficerGoes(p, window, dt) && Math.Abs(TurnTo(p, toCar, dt * 0.8)) < 0.1) Next(VisitStep.Greeting);
                break;
            case VisitStep.Greeting:
                p.Outfit = OfficerSalutes;
                TurnTo(p, toCar, dt);
                if (since > 3) Next(VisitStep.Reading);
                break;
            case VisitStep.Reading:
                p.Outfit = OfficerReads;
                if (since > 4.2) Next(VisitStep.SendingOff);
                break;
            case VisitStep.SendingOff:
                p.Outfit = OfficerSendsOff;
                if (since > 4 || Vec2.Dist(p.Pos, Player.Pos) > 5) Next(VisitStep.AtPost);
                break;
        }
    }

    /// <summary>Sends an officer somewhere on foot, round the cars in his way (UpdatePedestrians walks him). True once he is there.</summary>
    private bool OfficerGoes(Pedestrian p, Vec2 goal, double dt)
    {
        double left = Vec2.Dist(p.Pos, goal);
        if (left < 0.15) { p.From = p.To = p.Pos; p.Gait = 0; return true; }
        p.BasePace = p.Pace = left > 12 ? 2.4 : 1.5;   // a long way: he hurries
        var via = goal;
        Round(Player.Pos, Player.Heading, Player.Length, Player.Width);
        if (_checkpoint is { } c) Round(c.Pos, c.Heading, c.Length, c.Width);
        // From a standstill he turns round first, so as not to brush against the car beside him.
        var dir = (via - p.Pos).Normalized;
        if (p.Gait < 0.1 && Math.Abs(MathUtil.WrapAngle(dir.Angle - p.Heading.Angle)) > 0.5) { TurnTo(p, dir, dt * 0.8); via = p.Pos; }
        p.From = p.To = via;
        return false;

        // The straight way leads through this car: by the corner that makes the shortest way round.
        void Round(Vec2 car, Vec2 h, double length, double width)
        {
            if (!Blocked(p.Pos, via)) return;
            double best = double.MaxValue;
            var to = via;
            foreach (var (f, r) in new[] { (1, 1), (1, -1), (-1, 1), (-1, -1) })
            {
                var corner = car + h * (f * (length / 2 + 0.6)) + h.Right * (r * (width / 2 + 0.6));
                double way = Vec2.Dist(p.Pos, corner) + Vec2.Dist(corner, to) + (Blocked(corner, to) ? 20 : 0) + (r < 0 ? 3 : 0);   // rather not on the side of the traffic
                if (Blocked(p.Pos, corner) || Vec2.Dist(p.Pos, corner) < 0.15 || way >= best) continue;
                (best, via) = (way, corner);
            }

            bool Blocked(Vec2 a, Vec2 b)
            {
                int n = (int)(Vec2.Dist(a, b) / 0.2) + 1;
                for (int k = 1; k <= n; k++) if (InCar(Vec2.Lerp(a, b, (double)k / n), car, h, length, width, 0.35)) return true;
                return false;
            }
        }
    }

    /// <summary>A serious fault this very moment, with the police looking on.</summary>
    private void WatchForOffences()
    {
        if (Time < _policeQuietUntil || Finished || Player.Disabled) return;
        DriveEvent? seen = null;
        foreach (var e in NewEvents) if (e.Severity >= Severity.Serious && PoliceCare(e.Code)) { seen = e; break; }
        if (seen == null) return;
        foreach (var v in Vehicles)
        {
            if (v.Kind != VehicleKind.Police || v.Done) continue;
            var rel = v.Pos - Player.Pos;
            // Along the road they see a long way; round a corner only what is close.
            if (rel.Length > (Math.Abs(Vec2.Dot(rel, Player.Heading.Right)) < 9 ? 110 : 35)) continue;
            OrderToStop(PoliceOrderKind.Offence, seen.Title, v);
            return;
        }
    }

    /// <summary>What a patrol car does about its speed while it deals with us.</summary>
    private double PatrolTarget(Vehicle v, double target)
    {
        if (!ReferenceEquals(v, _patrol)) return target;
        var rel = v.Pos - Player.Pos;
        double d = rel.Length;
        if (d > 70) return target;
        bool waiting = _policeStill > 0.5 && d < 45;
        v.Hazard = waiting && v.Speed < 0.3;
        if (waiting) return 0;
        return Vec2.Dot(rel, Player.Heading) > 0 ? Math.Min(target, 6) : target;   // ahead of us: it holds us up
    }

    // ---- checkpoints

    /// <summary>Where along a block a checkpoint may stand, best first (shares of its length).</summary>
    private static readonly double[] CheckpointSpots = [0.55, 0.65, 0.45, 0.75, 0.35];

    /// <summary>Room for the police car and the officer behind it: no crossing, and no parked car on this side.</summary>
    private bool CheckpointFits(Edge e, Vec2 at, Vec2 dir)
    {
        if (e.HasCrosswalk && Vec2.Dist(City.Nodes[e.A].Pos + e.Dir * e.CrosswalkS, at) < 12) return false;
        foreach (var pc in City.ParkedNear(at, 10))
        {
            var rel = pc.Pos - at;
            if (Math.Abs(Vec2.Dot(rel, dir.Right)) < 2.5 && Vec2.Dot(rel, dir) is > -9 and < 5.5) return false;
        }
        return true;
    }

    private void UpdateCheckpoint()
    {
        if (_checkpoint is { } c)
        {
            var rel = c.Pos - Player.Pos;
            double ahead = Vec2.Dot(rel, Player.Heading), d = rel.Length;
            if (c.Done || d > 560 || d > 150 && ahead < 0)
            {
                c.Done = true;
                if (_checkpointOfficer != null) _checkpointOfficer.State = PedState.Done;
                _checkpoint = null; _checkpointOfficer = null;
                _nextCheckpointAt = Time + 70 + _rng.NextDouble() * 90;
                return;
            }
            // A routine check: he waves us in.
            if (_checkpointWaves && _policeOrder == PoliceOrderKind.None && ahead > 20 && d < 75 && Vec2.Dot(c.Heading, Player.Heading) > 0.7 && Math.Abs(Vec2.Dot(rel, Player.Heading.Right)) < 12)
            {
                _checkpointWaves = false;
                _postPose = OfficerPullOver;
                OrderToStop(PoliceOrderKind.Papers, "", c);
            }
            return;
        }
        if (Time < _nextCheckpointAt || Nav.Edge < 0 || Route.Count < 2) return;
        _nextCheckpointAt = Time + 5;   // nowhere suitable: look again soon
        double dist = Vec2.Dist(Player.Pos, City.Nodes[Route[0]].Pos);
        for (int k = 0; k + 1 < Route.Count && dist < 430; k++)
        {
            var a = City.Nodes[Route[k]]; var b = City.Nodes[Route[k + 1]];
            var e = City.EdgeBetween(a.Id, b.Id);
            if (e == null) return;
            double from = dist;
            dist += e.Length;
            if (from < 150 || e.Slip || e.Structure != Structure.None || a.Crossing || b.Crossing || e.HasNarrow || e.School || a.Bend || b.Bend || e.Length - a.Box - b.Box < 40) continue;
            var dir = (b.Pos - a.Pos).Normalized;
            double side = e.Zone == Zone.City ? e.ParkLat : e.Half + 1.15, s = 0;
            foreach (double part in CheckpointSpots)
            {
                double q = a.Box + (e.Length - a.Box - b.Box) * part;
                if (CheckpointFits(e, a.Pos + dir * q + dir.Right * side, dir)) { s = q; break; }
            }
            if (s == 0) continue;
            var path = Path.Build(City, new List<int> { a.Id, b.Id });
            var car = AddVehicle(path, s - a.Box, VehicleKind.Police, 0, 0);
            car.Stationed = true;
            car.Speed = 0;
            car.Lateral = car.LateralTarget = side - e.DriveOff;
            car.Place();
            _checkpoint = car;
            // On the edge of the pavement or the verge, behind the car: out of the way of whoever pulls in.
            PostOfficer(a.Pos + dir * (s - 6) + dir.Right * (e.Half + 0.7), -dir, OfficerAtRest);
            _checkpointWaves = _rng.NextDouble() < 0.35 && Time > _policeQuietUntil;
            MaybeRadar(e, a, dir, s);
            return;
        }
    }

    // ---- directing the traffic at a junction

    private Pedestrian? _trafficOfficer;
    private double _nextOfficerAt = 20;
    private bool _officerAnnounced;
    private Vec2 _officerFacing;

    private void UpdateTrafficOfficer(double dt)
    {
        if (City.Directed is not { } o || _trafficOfficer == null) { PlaceTrafficOfficer(); return; }
        var node = City.Nodes[o.Node];
        var rel = node.Pos - Player.Pos;
        double d = rel.Length;
        if (d > 560 || d > 110 && Vec2.Dot(rel, Player.Heading) < 0 && Nav.Toward != o.Node)
        {
            _trafficOfficer.State = PedState.Done;
            _trafficOfficer = null;
            City.Directed = null;
            _nextOfficerAt = Time + (Rush ? 40 : 80) + _rng.NextDouble() * 80;
            return;
        }
        if (!_officerAnnounced && d < 85 && Nav.Toward == o.Node && Nav.InNode < 0)
        {
            _officerAnnounced = true;
            AddEvent(new DriveEvent(Time, Severity.Info, "officer-ahead", "A police officer is directing the traffic",
                "When an officer directs the traffic, follow him, not the lights. Front or back towards you: stop. Side towards you: go.", "signs"));
        }
        // He turns round as people do, not in a blink.
        TurnTo(_trafficOfficer, _officerFacing, dt * 0.55);
        double t = Time - o.Since;
        switch (o.Phase)
        {
            case LightColor.Green:
                // He lets a road run while it has traffic, but nobody waits for ever.
                var (moving, waiting) = (Arriving(o.Node, o.Horizontal), Arriving(o.Node, !o.Horizontal));
                // An ambulance on the other road does not wait, and one on this road is not stopped.
                if (t > 2.5 && SirenOn(o.Node, !o.Horizontal)) Signal(LightColor.Amber);
                else if (!SirenOn(o.Node, o.Horizontal) && (waiting > 0 && (t > 9 && waiting > moving || t > 6 && moving == 0 || t > 18) || t > 26)) Signal(LightColor.Amber);
                break;
            case LightColor.Amber:
                if (t > 3) Signal(LightColor.Red);
                break;
            case LightColor.Red:
                // The others may go when he has turned round and the junction is empty (but a car stuck in it does not stop the town).
                if (t > 2 && (t > 7 || !MovingUsers().Any(u => InBox(u.Pos, node, 0)))) { o.Horizontal = !o.Horizontal; Signal(LightColor.Green); }
                break;
        }

        void Signal(LightColor phase)
        {
            o.Phase = phase; o.Since = Time;
            // His arm goes up: everybody stops. Then he turns to face the road he has stopped, which leaves him side-on to the one
            // that goes next: he only has to spread his arms.
            _trafficOfficer!.Outfit = phase == LightColor.Green ? OfficerArmsOut : OfficerArmUp;
            if (phase == LightColor.Red) _officerFacing = FacingStopped(node, o.Horizontal);
        }
    }

    /// <summary>The way an officer looks at the road he stops: towards the learner if they are on it, else where most of the traffic comes from.</summary>
    private Vec2 FacingStopped(Node node, bool horizontal)
    {
        var along = City.AxisOf(node, horizontal);
        double weight = 0;
        foreach (var u in MovingUsers())
            if (TryApproach(u, out var at, out var dir, out var dist) && at == node.Id && dist < 45 && City.Along(node, dir) == horizontal)
                weight -= Vec2.Dot(dir, along) * (u is PlayerCar ? 100 : 1);
        return weight < 0 ? -along : along;
    }

    /// <summary>Somebody with a siren is coming up to the junction on one of its two roads.</summary>
    private bool SirenOn(int node, bool horizontal)
    {
        foreach (var v in Vehicles)
            if (v.Siren && TryApproach(v, out var at, out var dir, out var dist) && at == node && dist < 70 && City.Along(City.Nodes[node], dir) == horizontal) return true;
        return false;
    }

    /// <summary>Vehicles coming up to the junction (or waiting at it) on one of its two roads.</summary>
    private int Arriving(int node, bool horizontal)
    {
        int n = 0;
        foreach (var u in MovingUsers())
            if (TryApproach(u, out var at, out var dir, out var dist) && at == node && dist < 45 && City.Along(City.Nodes[node], dir) == horizontal) n++;
        return n;
    }

    /// <summary>Sends an officer to a town junction further along the route, out of sight for now.</summary>
    private void PlaceTrafficOfficer()
    {
        if (SolarHour is < 7 or > 19) return;   // in daylight only: he has to be seen
        if (Time < _nextOfficerAt || Nav.Edge < 0 || Route.Count < 2) return;
        _nextOfficerAt = Time + 5;
        double dist = Vec2.Dist(Player.Pos, City.Nodes[Route[0]].Pos);
        for (int k = 0; k + 1 < Route.Count && dist < 450; k++)
        {
            var n = City.Nodes[Route[k]];
            if (dist > 170 && n.Zone == Zone.City && n.Degree >= 3 && !n.Roundabout && n.Edges.All(id => City.Edges[id].OneWay == 0) && _rng.NextDouble() < (n.Control == NodeControl.Light ? 0.6 : 0.35)
                && (_checkpoint == null || Vec2.Dist(_checkpoint.Pos, n.Pos) > 60))
            {
                bool horizontal = _rng.NextDouble() < 0.5;
                City.Directed = new City.Direction { Node = n.Id, Since = Time, Horizontal = horizontal };
                _officerFacing = FacingStopped(n, !horizontal);   // side-on to the road that goes
                _trafficOfficer = Officer(n.Pos, _officerFacing, OfficerArmsOut);
                _officerAnnounced = false;
                return;
            }
            dist += Vec2.Dist(n.Pos, City.Nodes[Route[k + 1]].Pos);
        }
    }

    /// <summary>Turning left, the planned path cuts close to the middle of the junction: go round the officer, passing in front of him.</summary>
    private void StepRound(Vehicle v)
    {
        if (_trafficOfficer == null || v.Stationed || v.Done) return;
        var rel = _trafficOfficer.Pos - v.Pos;
        const double reach = 8;
        double along = Vec2.Dot(rel, v.Heading), side = Vec2.Dot(rel, v.Heading.Right);
        double need = v.Width / 2 + 0.75 - Math.Abs(side);
        if (need <= 0 || Math.Abs(along) > reach) return;
        double w = 1 - Math.Abs(along) / reach;
        w = w * w * (3 - 2 * w);
        v.Pos += v.Heading.Right * (side >= 0 ? -need * w : need * w);
    }
}
