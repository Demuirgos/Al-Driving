namespace ElDriving.Sim;

/// <summary>
/// What the learner meets beside and across the open road (see City.Roadside.cs): speed bumps that jolt the car and are
/// judged by the speed they are taken at; toll plazas, where the motorway widens to booths with barriers and narrows
/// again; fixed speed cameras and the gendarmerie's radar checks; grand taxis that pull up wherever someone waves; and
/// animal-drawn carts, slow, unlit at night, easily startled by a horn and liable to turn off across the road.
/// Everything here draws from its own random sequence, so a seed plays out as it did before for everything else.
/// </summary>
public sealed partial class Simulation
{
    private Random? _roadsideRng;
    private Random RoadsideRng => _roadsideRng ??= new Random(Config.Seed * 104729 + 31);

    /// <summary>Codes not judged on a toll plaza: everybody slows, stops, changes lanes and spreads over the booths there.</summary>
    private static readonly HashSet<string> TollExempt = new()
    {
        "too-slow", "motorway-stop", "emergency-lane", "straddle", "line", "lane-signal", "blind-spot", "keep-right", "weaving", "centre",
        "stop-lane", "mirrors", "moving-off", "undertake", "observation", "hesitation", "breakdown-lane", "no-hazard"
    };
    /// <summary>...and on the motorway either side of it, where the limit steps down to the booths.</summary>
    private static readonly HashSet<string> NearTollExempt = new() { "too-slow", "keep-right", "undertake", "no-hazard", "motorway-stop" };

    private bool RoadsideExempt(string code)
    {
        if (Nav.Edge < 0) return false;
        var e = City.Edges[Nav.Edge];
        return e.Toll ? TollExempt.Contains(code) : e.NearToll && NearTollExempt.Contains(code);
    }

    /// <summary>Every tick, after the rules: bumps, plazas and cameras under the learner's wheels.</summary>
    private void JudgeRoadside(double dt)
    {
        UpdateBarriers(dt);
        if (Nav.Edge < 0) { _bumpPrev = double.NaN; _camPrev = double.NaN; return; }
        var e = City.Edges[Nav.Edge];
        if (Nav.InNode >= 0) { _bumpPrev = double.NaN; _camPrev = double.NaN; }
        else
        {
            JudgeBump(e);
            JudgeCamera(e);
        }
        JudgeToll(e, dt);
        UpdateRadar();
        MaintainGrandTaxis(dt);
    }

    // ------------------------------------------------------------------ speed bumps

    /// <summary>The body's heave (m) and pitch (rad, nose up) on its springs, for the renderer.</summary>
    public double BodyHeave { get; private set; }
    public double BodyPitch { get; private set; }
    private double _heaveVel, _pitchVel, _bumpFrontPrev = double.NaN, _bumpRearPrev = double.NaN;
    private int _bumpEdge = -1;
    private double _bumpPrev = double.NaN;
    private bool _bumpPraised;

    private static double BumpProfile(double x) => Math.Abs(x) >= City.BumpLength / 2 ? 0 : City.BumpHeight * Math.Pow(Math.Cos(Math.PI * x / City.BumpLength), 2);

    /// <summary>Distance from the bump along the learner's direction of travel, for a point <paramref name="ahead"/> m in front of the car's centre.</summary>
    private double BumpOffset(Edge e, double ahead)
    {
        bool fromA = Nav.From == e.A;
        double sA = fromA ? Nav.S : e.Length - Nav.S;
        double s = sA + (fromA ? ahead : -ahead);
        return fromA ? s - e.BumpS : e.BumpS - s;
    }

    /// <summary>The body rides over a bump on its springs (called with the car's physics), and loses a little speed as each axle hits.</summary>
    private void RideBumps(double dt)
    {
        var p = Player;
        double front = 0, rear = 0;
        Edge? e = Nav.Edge >= 0 && Nav.InNode < 0 ? City.Edges[Nav.Edge] : null;
        if (e is { HasBump: true } && Math.Abs(Nav.LatOwn) <= e.Half + 0.3)
        {
            double xf = BumpOffset(e, p.CgToFront), xr = BumpOffset(e, -p.CgToRear);
            front = BumpProfile(xf); rear = BumpProfile(xr);
            if (_bumpEdge == e.Id)
            {
                // Each axle that climbs onto it at speed is knocked back a little.
                double u = Math.Abs(p.U);
                if (_bumpFrontPrev < -City.BumpLength / 2 && xf >= -City.BumpLength / 2) p.U -= Math.Sign(p.U) * Math.Min(u, 0.02 * u + 0.004 * u * u);
                if (_bumpRearPrev < -City.BumpLength / 2 && xr >= -City.BumpLength / 2) p.U -= Math.Sign(p.U) * Math.Min(Math.Abs(p.U), 0.015 * u + 0.003 * u * u);
            }
            (_bumpEdge, _bumpFrontPrev, _bumpRearPrev) = (e.Id, xf, xr);
        }
        else (_bumpEdge, _bumpFrontPrev, _bumpRearPrev) = (-1, double.NaN, double.NaN);

        // A damped spring each for heave and pitch, driven by the height of the road under the axles.
        double wb = Math.Max(1.2, p.CgToFront + p.CgToRear);
        double zRoad = (front + rear) / 2, thRoad = (front - rear) / wb;
        int n = Math.Max(1, (int)Math.Ceiling(dt / 0.005));
        double h = dt / n;
        for (int k = 0; k < n; k++)
        {
            _heaveVel += (110 * (zRoad - BodyHeave) - 7 * _heaveVel) * h;
            BodyHeave += _heaveVel * h;
            _pitchVel += (130 * (thRoad - BodyPitch) - 8 * _pitchVel) * h;
            BodyPitch += _pitchVel * h;
        }
        BodyHeave = MathUtil.Clamp(BodyHeave, -0.12, 0.2);
        BodyPitch = MathUtil.Clamp(BodyPitch, -0.12, 0.12);
    }

    /// <summary>The front wheels reach the bump: judged on the speed (Art. 30, the sign A-bumps warns of it).</summary>
    private void JudgeBump(Edge e)
    {
        // (not in a guided drive: the autopilot drives between the questions, to the stage's timing)
        if (!e.HasBump || Player.U < 0.5 || Situation != null) { _bumpPrev = double.NaN; return; }
        double x = BumpOffset(e, Player.CgToFront);
        double prev = _bumpPrev;
        _bumpPrev = x;
        if (double.IsNaN(prev) || prev >= 0 || x < 0 || x > 3) return;
        if (Math.Abs(Nav.LatOwn) > e.Half + 0.3) return;
        double kmh = MathUtil.Kmh(Player.Speed);
        if (kmh > 50)
            Fault("bump-speed", Severity.Serious, "Took a speed bump far too fast",
                $"You crossed the bump at {kmh:0} km/h: at that speed it throws the car and can break the suspension or make you lose control. Slow right down, to about 20 km/h, before you reach it.", "speed", 4);
        else if (kmh > 25)
            Fault("bump-speed", Severity.Minor, "Crossed a speed bump too fast",
                $"You crossed the bump at {kmh:0} km/h. The sign warns of it: brake before it, then cross at about 20 km/h, without braking on it.", "speed", 4);
        else if (!_bumpPraised && kmh <= 20)
        {
            _bumpPraised = true;
            Pass("bump-speed", "Slowed down for the speed bump", "You slowed down before the bump and crossed it gently.", "speed");
        }
    }

    // ------------------------------------------------------------------ speed cameras

    private double _camPrev = double.NaN, _flashAt = -99;
    private Vec2 _flashPos;

    /// <summary>Where a camera stands: on the verge, on the right of the traffic it watches.</summary>
    private Vec2 CameraPos(Edge e)
    {
        var dir = e.CameraFrom == e.A ? e.Dir : -e.Dir;
        return City.Nodes[e.A].Pos + e.Dir * e.CameraS + dir.Right * (e.Half + (e.Zone == Zone.Motorway ? 2.6 : 1.6));
    }

    private void JudgeCamera(Edge e)
    {
        if (!e.HasCamera || Nav.From != e.CameraFrom || Situation != null) { _camPrev = double.NaN; return; }
        double sA = Nav.From == e.A ? Nav.S : e.Length - Nav.S;
        double x = Nav.From == e.A ? sA - e.CameraS : e.CameraS - sA;
        double prev = _camPrev;
        _camPrev = x;
        if (double.IsNaN(prev) || prev >= 0 || x < 0 || x > 6) return;
        double kmh = MathUtil.Kmh(Player.Speed);
        int limit = e.SpeedLimit;
        // A camera allows a small margin for the measurement.
        if (kmh <= limit + 3) return;
        _flashAt = Time;
        _flashPos = CameraPos(e);
        AddEvent(new DriveEvent(Time, Severity.Info, "speed-camera", "Flashed by a speed camera",
            $"The camera measured {kmh:0} km/h where the limit is {limit} km/h. The fine comes by post, and the points with it.", "speed"));
        // The fault itself, unless the examiner has just marked the speeding already.
        if (!(_lastFault.TryGetValue("speeding", out var t) && Time - t < 15))
            Fault("camera-speed", Severity.Minor, "Over the limit at a speed camera",
                "A camera is announced by its sign: but the limit applies everywhere, not only where you are watched.", "speed", 10);
    }

    // ------------------------------------------------------------------ toll plazas

    private sealed class Barrier
    {
        public double Open;          // 0 down .. 1 up
        public double OpenUntil = -99;
        public bool Broken;
    }

    private readonly Dictionary<(int edge, int dir, int lane), Barrier> _barriers = new();

    private Barrier BarrierFor(int edge, int dir, int lane)
    {
        if (!_barriers.TryGetValue((edge, dir, lane), out var b)) _barriers[(edge, dir, lane)] = b = new Barrier();
        return b;
    }

    /// <summary>The middle of the barrier arm across booth lane <paramref name="lane"/>, for traffic going A→B (dir 1) or B→A (-1), and that direction.</summary>
    private (Vec2 pos, Vec2 dir) BarrierPos(Edge e, int dir, int lane)
    {
        var d = dir > 0 ? e.Dir : -e.Dir;
        return (City.Nodes[e.A].Pos + e.Dir * (e.TollS + dir * City.TollBarrier) + d.Right * City.TollLaneLat(lane), d);
    }

    private void OpenBarrier(int edge, int dir, int lane, double seconds)
    {
        var b = BarrierFor(edge, dir, lane);
        b.OpenUntil = Math.Max(b.OpenUntil, Time + seconds);
    }

    private void UpdateBarriers(double dt)
    {
        if (_barriers.Count == 0) return;
        List<(int, int, int)>? drop = null;
        foreach (var (key, b) in _barriers)
        {
            var e = City.Edges[key.edge];
            var (pos, d) = BarrierPos(e, key.dir, key.lane);
            if (Vec2.Dist(pos, Player.Pos) > 400) { (drop ??= new()).Add(key); continue; }
            if (b.Broken) { b.Open = 1; continue; }
            // It never comes down on somebody still under it.
            if (Time >= b.OpenUntil && b.Open > 0.05 && UnderBarrier(pos, d)) b.OpenUntil = Time + 0.5;
            double want = Time < b.OpenUntil ? 1 : 0;
            b.Open = MathUtil.Clamp(b.Open + Math.Sign(want - b.Open) * dt / 1.2, 0, 1);
        }
        if (drop != null) foreach (var k in drop) _barriers.Remove(k);
    }

    private bool UnderBarrier(Vec2 pos, Vec2 d)
    {
        bool Near(Vec2 at, Vec2 hd, double len)
        {
            var rel = at - pos;
            return Math.Abs(Vec2.Dot(rel, d)) < len / 2 + 1.0 && Math.Abs(Vec2.Dot(rel, d.Right)) < 2.2;
        }
        if (Near(Player.Pos, Player.Heading, Player.Length)) return true;
        foreach (var v in Vehicles) if (!v.Done && Near(v.Pos, v.Heading, v.Length)) return true;
        return false;
    }

    // the learner at a plaza
    private int _tollEdge = -1, _tollDir, _tollLane = -1;
    private bool _tollSpeedJudged, _tollPaid, _tollLaneFaulted, _tollMergeJudged, _tollSignalled, _tollLooked;
    private double _tollStill, _tollLatAtBarrier = double.NaN;

    private void JudgeToll(Edge e, double dt)
    {
        var p = Player;
        if (!e.Toll || Nav.InNode >= 0)
        {
            if (_tollEdge >= 0 && Nav.Edge != _tollEdge) _tollEdge = -1;
            return;
        }
        int dir = Nav.From == e.A ? 1 : -1;
        if (_tollEdge != e.Id || _tollDir != dir)
        {
            (_tollEdge, _tollDir, _tollLane) = (e.Id, dir, -1);
            _tollSpeedJudged = _tollPaid = _tollLaneFaulted = _tollMergeJudged = _tollSignalled = _tollLooked = false;
            _tollStill = 0; _tollLatAtBarrier = double.NaN;
        }
        double sA = dir > 0 ? Nav.S : e.Length - Nav.S;
        double along = (sA - e.TollS) * dir;                  // the car's centre, from the middle of the booths
        double toBarrier = City.TollBarrier - (along + p.Length / 2);
        if (Nav.LatOwn < 0) return;   // the other way's booths are no concern of ours here

        // Slow down early: 30 km/h at most in the last 25 m before the booths.
        if (!_tollSpeedJudged && toBarrier < 25 && toBarrier > 0)
        {
            _tollSpeedJudged = true;
            double kmh = MathUtil.Kmh(p.Speed);
            if (kmh > 30)
                Fault("toll-speed", Severity.Minor, "Came into the toll plaza too fast",
                    $"You were doing {kmh:0} km/h 25 m from the barrier. The limit steps down to the booths: slow down early, choose your lane, and arrive at walking pace.", "motorway", 20);
        }

        int lane = City.TollLaneAt(Nav.LatOwn);
        if (toBarrier < 10 && toBarrier > -1 && lane >= 0) _tollLane = lane;

        // At the barrier: stopped close enough to pay at the window.
        if (!_tollPaid && _tollLane >= 0 && toBarrier > -0.5 && toBarrier < 4 && Math.Abs(p.Speed) < 0.3)
        {
            _tollStill += dt;
            if (_tollLane == 0)
            {
                if (!_tollLaneFaulted && _tollStill > 2)
                {
                    _tollLaneFaulted = true;
                    Fault("toll-lane", Severity.Minor, "Took the Jawaz lane without a badge",
                        "The lane marked Jawaz is for vehicles with the electronic toll badge only: its barrier stays down for everyone else. Choose a lane with a green arrow, where you pay at the booth.", "motorway", 30);
                }
                if (_tollStill > 10) { _tollPaid = true; OpenBarrier(e.Id, dir, 0, 6); }
            }
            else if (_tollStill > 2.5)
            {
                _tollPaid = true;
                OpenBarrier(e.Id, dir, _tollLane, 6);
                Pass("toll-paid", "Paid at the toll booth", "You chose a booth early, stopped at the window and paid. Wait for the barrier to rise before moving off.", "motorway");
            }
        }
        else if (Math.Abs(p.Speed) >= 0.3) _tollStill = 0;

        // After the barrier the lanes close in to two: whoever moves across signals and looks first.
        if (toBarrier < 0 && double.IsNaN(_tollLatAtBarrier)) _tollLatAtBarrier = Nav.LatOwn;
        if (!double.IsNaN(_tollLatAtBarrier) && !_tollMergeJudged)
        {
            if (p.Signal == -1) _tollSignalled = true;
            if (CheckedMirror(-1, 1.5) || LookedLeft(1.5)) _tollLooked = true;
            if (along > City.TollTaper + 2)
            {
                _tollMergeJudged = true;
                if (_tollLatAtBarrier - Nav.LatOwn > 2)
                {
                    if (!_tollSignalled)
                        Fault("toll-merge-signal", Severity.Minor, "Did not signal when the toll lanes merged",
                            "Past the booths the lanes close in to two: indicate left before you move across, so the others know where you are going.", "motorway", 20);
                    else if (Observing && !_tollLooked)
                        Fault("toll-merge", Severity.Minor, "Merged after the toll without looking",
                            "Past the booths, cars from every booth fight for the same two lanes: check the left mirror and over your shoulder before moving across.", "motorway", 20);
                    else
                        Pass("toll-merge", "Merged smoothly after the toll", "You signalled, looked and fitted into the traffic as the lanes closed in.", "motorway");
                }
            }
        }
    }

    /// <summary>The barrier arms are solid while they are down: hitting one at speed breaks it.</summary>
    private void BarrierCollisions()
    {
        if (_barriers.Count == 0 && (Nav.Edge < 0 || !City.Edges[Nav.Edge].Toll)) return;
        if (Nav.Edge < 0) return;
        var e = City.Edges[Nav.Edge];
        if (!e.Toll) return;
        var p = Player;
        for (int dir = -1; dir <= 1; dir += 2)
            for (int lane = 0; lane < City.TollLanes; lane++)
            {
                var (pos, d) = BarrierPos(e, dir, lane);
                if (Vec2.Dist(pos, p.Pos) > p.Length / 2 + 2.5) continue;
                var b = BarrierFor(e.Id, dir, lane);
                if (b.Broken || b.Open > 0.6) continue;
                var c = BoxContact(p.Pos, p.Heading, p.Length, p.Width, pos, d, 0.25, City.TollLaneWidth);
                if (c == null) continue;
                var (nrm, depth, pt) = c.Value;
                if (Math.Abs(p.U) > 3)
                {
                    // Through it: the arm snaps.
                    b.Broken = true;
                    p.U *= 0.85;
                    DamagePlayer(pt, 1.2);
                    Fault("toll-barrier", Severity.Serious, "Drove through the toll barrier",
                        "Stop at the booth and wait for the barrier to rise. Breaking it is an offence, and you still owe the toll.", "motorway", 30);
                    continue;
                }
                p.Pos += nrm * (depth + 0.02);
                ApplyContact(pt, nrm, Vec2.Zero, 0, 0.1, 0.4);
            }
    }

    /// <summary>A toll plaza on the path ahead of a vehicle: its edge, the path distance of the middle of the booths and the direction.</summary>
    private (Edge e, double s, int dir)? TollAhead(Vehicle v, double range)
    {
        foreach (var sp in v.Path.Spans)
        {
            if (sp.S1 < v.S - 40) continue;
            if (sp.S0 > v.S + range) break;
            var e = City.Edges[sp.Edge];
            if (!e.Toll) continue;
            bool fromA = sp.FromNode == e.A;
            double fromNode = fromA ? e.TollS : e.Length - e.TollS;
            double s = sp.S0 + fromNode - City.Nodes[sp.FromNode].Box - sp.StartOffset;
            return (e, s, fromA ? 1 : -1);
        }
        return null;
    }

    /// <summary>A speed bump on the path ahead: the path distance to it, or NaN.</summary>
    private double BumpAhead(Vehicle v, double range)
    {
        foreach (var sp in v.Path.Spans)
        {
            if (sp.S1 < v.S - 5) continue;
            if (sp.S0 > v.S + range) break;
            var e = City.Edges[sp.Edge];
            if (!e.HasBump) continue;
            double fromNode = sp.FromNode == e.A ? e.BumpS : e.Length - e.BumpS;
            double s = sp.S0 + fromNode - City.Nodes[sp.FromNode].Box - sp.StartOffset;
            double d = s - v.S;
            if (d > -(v.Length / 2 + City.BumpLength / 2) && d < range) return d;
        }
        return double.NaN;
    }

    /// <summary>The traffic at bumps and plazas (and the carts' turns): a cap on the speed, a stop line, a lane.</summary>
    private void RoadsideAi(Vehicle v, double dt, ref double target, ref double stopGap)
    {
        if (v.Kind == VehicleKind.Parked || City.Course != null) return;

        // Bumps: everybody slows down for them, some more than others (a guided drive keeps its stage's timing).
        double bump = Situation != null ? double.NaN : BumpAhead(v, 70);
        if (!double.IsNaN(bump))
        {
            double over = v.Heavy ? 3.5 : v.Kind is VehicleKind.Bicycle or VehicleKind.Cart or VehicleKind.Tractor ? 99 : 4.5 + 3.5 * v.Aggression;
            target = Math.Min(target, Math.Sqrt(over * over + 2 * 1.6 * Math.Max(0, bump - v.Length / 2 - 2)));
        }

        if (v.Kind == VehicleKind.Cart) CartAi(v, ref target);

        var toll = TollAhead(v, 170);
        // Out of range of the plaza: forget it, and leave any booth lane still held (never an overtake in progress).
        if (toll is not { } t) { if (v.TollEdge >= 0) { v.TollEdge = -1; if (v.LateralTarget > 0 && v.Bypass == null) v.LateralTarget = 0; } return; }
        var (e, sToll, dir) = t;
        double front = v.S + v.Length / 2;
        double toBarrier = sToll + City.TollBarrier - front;
        if (v.TollEdge != e.Id)
        {
            v.TollEdge = e.Id;
            v.TollPaid = false; v.TollWait = 0;
            v.TollBadge = v.Siren || v.Kind == VehicleKind.Police || !v.Heavy && !IsPilot(v) && (v.Id * 7919 % 100) < 45;
            v.TollLane = v.TollBadge ? 0 : v.Heavy ? 2 : IsPilot(v) ? 1 : 1 + v.Id % 2;
        }
        double tail = v.S - v.Length / 2 - sToll;
        if (tail > City.TollIslandHalf + 3)
        {
            // Past the islands: back into the lanes as they close in.
            if (tail < City.TollTaper + 12 && v.LateralTarget > 0) { v.Bypass = null; v.LateralTarget = 0; }
            return;
        }
        if (toBarrier > 150) return;
        // No overtaking on the way in; then, where the road widens, out to the chosen booth.
        if (v.Bypass != null || v.LateralTarget < 0) { v.Bypass = null; v.LateralTarget = 0; }
        if (toBarrier < 55) v.LateralTarget = City.TollLaneLat(v.TollLane) - e.DriveOff;
        var b = BarrierFor(e.Id, dir, v.TollLane);
        if (toBarrier > -0.5)
        {
            // Walking pace at the booths; a badge holder rolls through at 15 km/h.
            double booth = v.TollBadge ? 4.2 : 2.0;
            target = Math.Min(target, Math.Sqrt(booth * booth + 2 * 1.3 * Math.Max(0, toBarrier - 2)));
            if (v.TollBadge && toBarrier < 9) OpenBarrier(e.Id, dir, v.TollLane, 3);
            if (b.Open < 0.95 && !b.Broken) stopGap = Math.Min(stopGap, Math.Max(0, toBarrier - 0.9));
            if (!v.TollBadge && !v.TollPaid && !IsPilot(v) && toBarrier < 3.2 && v.Speed < 0.3)
            {
                v.TollWait += dt;
                if (v.TollWait > 3.5 + v.Id % 3) { v.TollPaid = true; OpenBarrier(e.Id, dir, v.TollLane, 4); }
            }
        }
    }

    // ------------------------------------------------------------------ the gendarmerie's radar

    private bool _radar;
    private Vec2 _radarPos, _radarDir;
    private Pedestrian? _radarOfficer;
    private double _radarMax;
    private bool _radarDone;

    /// <summary>A checkpoint just set up on a country road may be a radar check: the speed is taken some way before the police car.</summary>
    private void MaybeRadar(Edge e, Node a, Vec2 dir, double s)
    {
        _radar = false;
        if (e.Zone is not (Zone.Rural or Zone.Mountain or Zone.Motorway) || s - a.Box < 34 || RoadsideRng.NextDouble() > 0.5) return;
        _radar = true;
        _radarDone = false;
        _radarMax = 0;
        _radarDir = dir;
        _radarPos = a.Pos + dir * (s - 26) + dir.Right * (e.Half + 1.4);
        _radarOfficer = Officer(_radarPos + dir * 0.9 + dir.Right * 0.4, -dir, OfficerReads);
        _checkpointWaves = false;   // they stop the ones the radar caught
    }

    private void UpdateRadar()
    {
        if (!_radar) return;
        if (_checkpoint == null)
        {
            _radar = false;
            if (_radarOfficer != null) _radarOfficer.State = PedState.Done;
            _radarOfficer = null;
            return;
        }
        if (_radarDone || Nav.Edge < 0) return;
        var rel = _radarPos - Player.Pos;
        double ahead = Vec2.Dot(rel, _radarDir);
        if (Vec2.Dot(Player.Heading, _radarDir) < 0.7 || Math.Abs(Vec2.Dot(rel, _radarDir.Right)) > 14) return;
        if (ahead < 110 && ahead > -2) _radarMax = Math.Max(_radarMax, MathUtil.Kmh(Player.Speed));
        if (ahead > -2) return;
        _radarDone = true;
        int limit = City.Edges[Nav.Edge].SpeedLimit;
        if (_radarMax > limit + 5 && _policeOrder == PoliceOrderKind.None)
        {
            AddEvent(new DriveEvent(Time, Severity.Info, "radar", "Caught by a gendarmerie radar",
                $"Radar: {_radarMax:0} km/h in a {limit} km/h zone. The gendarme waves you in at the car further on.", "speed"));
            _postPose = OfficerPullOver;
            OrderToStop(PoliceOrderKind.Offence, $"Radar: {_radarMax:0} km/h in a {limit} km/h zone", _checkpoint);
        }
    }

    // ------------------------------------------------------------------ grand taxis

    private readonly List<Vehicle> _grandTaxis = new();
    private double _grandTimer;

    /// <summary>Grand taxis run between towns: out on the country and mountain roads.</summary>
    private static bool GrandRoad(Edge e) => e.Zone is Zone.Rural or Zone.Mountain && !e.Slip;

    /// <summary>One or two grand taxis about on a free drive, from their own random sequence.</summary>
    private void MaintainGrandTaxis(double dt)
    {
        foreach (var g in _grandTaxis) if (!g.Done && Vec2.Dist(g.Pos, Player.Pos) > 330) g.Done = true;
        _grandTaxis.RemoveAll(g => g.Done || !Vehicles.Contains(g));
        _grandTimer += dt;
        if (_grandTimer < 2.5) return;
        _grandTimer = 0;
        if (Drill != null || Situation != null || City.Course != null || VehicleTarget <= 0 || _grandTaxis.Count >= 2) return;
        if (RoadsideRng.NextDouble() > 0.3) return;
        var roads = NearEdges().Where(e => GrandRoad(e) && e.Structure == Structure.None && !e.HasNarrow && e.Length > 60).ToList();
        if (roads.Count == 0) return;
        var road = roads[RoadsideRng.Next(roads.Count)];
        int from = road.OneWay < 0 ? road.B : road.OneWay > 0 ? road.A : RoadsideRng.Next(2) == 0 ? road.A : road.B;
        if (!road.Allows(from)) return;
        var taxi = SpawnGrandTaxi(road, from, -1, false);
        if (taxi != null) _grandTaxis.Add(taxi);
    }

    private Vehicle? SpawnGrandTaxi(Edge e, int from, double s, bool scenario)
    {
        int to = e.Other(from);
        var walk = City.RandomWalk(RoadsideRng, to, from, 8, GrandRoad);
        var nodes = new List<int> { from };
        nodes.AddRange(walk.Count > 0 && walk[0] == to ? walk : new List<int> { to });
        if (nodes.Count < 2) return null;
        var path = Path.Build(City, nodes);
        if (s < 0)
        {
            double room = e.Length - City.Nodes[e.A].Box - City.Nodes[e.B].Box - 8;
            if (room < 10) return null;
            s = City.Nodes[from].Box + 4 + RoadsideRng.NextDouble() * room;
            var (pos, _) = path.Sample(s);
            double d = Vec2.Dist(pos, Player.Pos);
            if (d < 90 || d > 260) return null;
            if (Vehicles.Any(o => Vec2.Dist(o.Pos, pos) < 12)) return null;
        }
        var v = AddVehicle(path, s, VehicleKind.Taxi, 4, 99, scenario: true, random: RoadsideRng);
        v.Grand = true;
        v.Length = 4.75;
        v.Width = 1.8;
        double agg = 0.55 + 0.45 * RoadsideRng.NextDouble();
        v.Aggression = agg;
        v.Accel = 1.9 + agg * 1.0;
        v.Decel = 3.0 + agg;
        v.Headway = 1.3 - agg * 0.5;
        v.MinGap = 1.8;
        v.Reaction = 0.4;
        v.SpeedFactor = scenario ? 0.95 : 0.95 + agg * 0.18;
        v.CruiseFactor = scenario ? 1 : 0.95 + 0.2 * RoadsideRng.NextDouble();
        v.NextPulloverAt = Time + (scenario ? 0 : 6 + RoadsideRng.NextDouble() * 20);
        v.Place();
        return v;
    }

    /// <summary>
    /// A grand taxi stops for whoever waves at the roadside: it decides late, brakes hard, often without a signal, stands
    /// half in the lane with its hazards on while the passenger gets in, then pulls out again in a hurry.
    /// </summary>
    private double GrandPullover(Vehicle v, double dt, double distBox)
    {
        var span = v.Path.SpanAt(v.S);
        if (double.IsNaN(v.PulloverS))
        {
            bool due = !double.IsNaN(v.FareAt) ? v.S >= v.FareAt : Time >= v.NextPulloverAt && RoadsideRng.NextDouble() < 0.07 * dt;
            if (!due || distBox < 30 || v.Bypass != null || span == null) return double.MaxValue;
            double ahead = Math.Max(7, v.Speed * 1.1 + 3);
            if (v.Path.SpanAt(v.S + ahead) != span) return double.MaxValue;
            var e = City.Edges[span.Edge];
            if (e.Structure != Structure.None || e.Zone == Zone.Motorway || e.HasNarrow || e.HasCrosswalk && Math.Abs(e.CrosswalkS - (v.S - span.S0)) < 25)
                return double.MaxValue;
            v.FareAt = double.NaN;
            v.PulloverS = v.S + ahead;
            v.PulloverTimer = 0;
            // Somebody waving at the side of the road, where it will stop.
            var (spot, dir) = v.Path.Sample(v.PulloverS + 1);
            double side = e.Zone == Zone.City ? e.Half + 0.9 : e.Half + 0.7;
            var fare = Officer(spot + dir.Right * (side - e.DriveOff), -dir.Right, RoadsideRng.Next(5));
            fare.Color = RoadsideRng.Next(6);
            v.Fare = fare;
            return double.MaxValue;
        }

        double toSpot = v.PulloverS - v.S;
        bool arrived = toSpot <= 0.3 || (toSpot < 1.0 && v.Speed < 0.5);
        if (!arrived && v.PulloverTimer == 0)
        {
            if (span != null)
            {
                var e = City.Edges[span.Edge];
                // Over towards the verge, not all the way: half the car stays in the lane.
                v.LateralTarget = Math.Max(0.3, e.Half - 1.2 - e.DriveOff);
            }
            // A signal, if any, comes at the last moment.
            if (toSpot < 4 && v.Id % 4 == 0) v.Signal = 1;
            return toSpot;
        }
        v.PulloverTimer += dt;
        v.Hazard = true;
        if (v.Fare is { } f)
        {
            // The passenger walks to the back door and gets in.
            var door = v.Pos - v.Heading * 0.6 + v.Heading.Right * (v.Width / 2 + 0.35);
            if (f.State == PedState.Waiting && v.PulloverTimer > 0.6)
            {
                f.From = f.Pos; f.To = door; f.State = PedState.Crossing; f.Ambient = true; f.ResumeEdge = -1;
                f.Pace = f.BasePace = 1.3; f.Outfit = Math.Min(f.Outfit, 4);
            }
            if (f.State == PedState.Done || Vec2.Dist(f.Pos, door) < 0.4) { Pedestrians.Remove(f); v.Fare = null; v.PulloverTimer = Math.Min(v.PulloverTimer, 1.5); }
            else if (v.PulloverTimer < 25) return 0;
            else { f.State = PedState.Done; v.Fare = null; }
        }
        if (v.PulloverTimer < 2.6) return 0;
        // Out again as soon as nothing is right alongside.
        bool passing = MovingUsers().Any(u => !ReferenceEquals(u, v) && Vec2.Dist(u.Pos, v.Pos) < 7
            && Vec2.Dot(u.Pos - v.Pos, v.Heading) < 3 && Vec2.Dot(u.Pos - v.Pos, v.Heading.Right) < 0);
        if (passing) return 0;
        v.Signal = v.Id % 3 == 0 ? -1 : 0;
        v.Hazard = false;
        v.LateralTarget = 0;
        v.PulloverS = double.NaN;
        v.PulloverTimer = 0;
        v.NextPulloverAt = Time + 35 + RoadsideRng.NextDouble() * 50;
        return double.MaxValue;
    }

    /// <summary>Next road for a grand taxi, from its own random sequence: the country roads, never the motorway.</summary>
    private bool ExtendGrandPath(Vehicle v)
    {
        if (!v.Grand) return false;
        var seq = v.Path.NodeSeq;
        if (seq.Count < 2 || v.Path.Spans.Count == 0) return true;
        var lastSpan = v.Path.Spans[^1];
        if (v.S < lastSpan.S0) return true;
        int a = seq[^2], b = seq[^1];
        var walk = City.RandomWalk(RoadsideRng, b, a, 8, GrandRoad);
        if (walk.Count < 2) return true;
        var nodes = new List<int> { a };
        nodes.AddRange(walk);
        v.S = v.S - lastSpan.S0 + lastSpan.StartOffset;
        v.Path = Path.Build(City, nodes);
        return true;
    }

    // ------------------------------------------------------------------ scenario: a grand taxi pulls up just ahead

    private void AddRoadsideOptions(List<(ScenarioType, Func<ActiveScenario?>)> options)
    {
        if (City.Course != null || !Enabled(ScenarioType.GrandTaxi)) return;
        var e = City.Edges[Nav.Edge];
        int count = ScenarioCounts.TryGetValue(ScenarioType.GrandTaxi, out var c) ? c : 0;
        if (!GrandRoad(e) || e.Structure != Structure.None || e.HasNarrow || Player.Speed < 6) return;
        if (e.Length - City.Nodes[Nav.Toward].Box - Nav.S < 95) return;
        if (Drill == null && (Time < 60 || count > 1 || RoadsideRng.NextDouble() > 0.03)) return;
        options.Add((ScenarioType.GrandTaxi, SetupGrandTaxi));
    }

    private ActiveScenario? SetupGrandTaxi()
    {
        var e = City.Edges[Nav.Edge];
        double s = Nav.S + 30 + RoadsideRng.NextDouble() * 8;
        var (pos, _) = Path.Build(City, new List<int> { Nav.From, Nav.Toward }).Sample(s);
        if (Vehicles.Any(o => Vec2.Dist(o.Pos, pos) < 14)) return null;
        var v = SpawnGrandTaxi(e, Nav.From, s, scenario: true);
        if (v == null) return null;
        v.Speed = Math.Max(4, Player.Speed * 0.9);
        v.FareAt = s + 18 + RoadsideRng.NextDouble() * 10;
        return new ActiveScenario { Edge = e.Id, Main = v, Point = pos };
    }

    private bool UpdateGrandTaxiScenario(ActiveScenario sc)
    {
        var v = sc.Main;
        bool over = v == null || v.Done || !Vehicles.Contains(v) || Time - sc.Start > 60
                    || Vec2.Dot(v.Pos - Player.Pos, Player.Heading) < -15 || Vec2.Dist(v.Pos, Player.Pos) > 200;
        if (!over) return false;
        bool hit = false;
        for (int k = sc.EventsAtStart; k < Events.Count; k++)
            if (Events[k].Code.StartsWith("collision", StringComparison.Ordinal) || Events[k].Code is "tailgating" or "harsh-brake") hit = true;
        // Praise only if the taxi did pull up in front of the learner (it decided: no fare left to stop for).
        if (!hit && v != null && double.IsNaN(v.FareAt))
            Pass("grand-taxi", "Ready for the grand taxi that pulled up",
                "Grand taxis stop wherever someone waves, often without a signal: keep your distance behind them and pass only when the way is clear.", "sharing");
        if (v != null && v.Fare != null) { v.Fare.State = PedState.Done; }
        return true;
    }

    // ------------------------------------------------------------------ carts

    private double _nextCartTurnAt = 60;

    /// <summary>Now and then a cart ahead of the learner turns off left into a track, across the oncoming lane, with only an arm for a signal.</summary>
    private void CartAi(Vehicle v, ref double target)
    {
        var span = v.Path.SpanAt(v.S);
        if (span == null) return;
        var e = City.Edges[span.Edge];
        if (v.CartTurning)
        {
            double edge = -(e.DriveOff + e.Half + 2.5);
            v.LateralTarget = edge;
            target = Math.Min(target, v.Lateral < edge + 0.6 ? 0 : 2.2);
            if (v.Lateral < edge + 0.6 && Vec2.Dist(v.Pos, Player.Pos) > 70) v.Done = true;
            return;
        }
        if (v.IsScenario || Time < _nextCartTurnAt || Drill != null || Situation != null || (v.Id * 2654435761u % 100) >= 30) return;
        if (e.Zone != Zone.Rural || e.Structure != Structure.None || e.Median > 0 || e.OneWay != 0) return;
        var rel = v.Pos - Player.Pos;
        double behind = Vec2.Dot(rel, Player.Heading);
        if (behind < 15 || behind > 45 || Math.Abs(Vec2.Dot(rel, Player.Heading.Right)) > 3 || Vec2.Dot(v.Heading, Player.Heading) < 0.9) return;
        if (!OncomingClear(v, 70, 5)) return;
        _nextCartTurnAt = Time + 120;
        v.CartTurning = true;
        AddEvent(new DriveEvent(Time, Severity.Info, "cart-turn", "A cart turns off across the road",
            "Carts turn into fields and tracks with no more warning than a raised arm. Hang back behind a cart, and pass it only when you can see where it is going.", "sharing"));
    }

    /// <summary>The horn near a horse or donkey: it can bolt (Art. 43). True when that was the fault.</summary>
    private bool HornAtCart()
    {
        foreach (var v in Vehicles)
        {
            if (v.Kind != VehicleKind.Cart || v.Done) continue;
            var rel = v.Pos - Player.Pos;
            if (rel.Length > 35 || Vec2.Dot(rel, Player.Heading) < -4) continue;
            Fault("horn-cart", Severity.Minor, "Sounded the horn at a cart",
                "A horse or a donkey can take fright at the horn and bolt into the road. Pass a cart slowly and give it plenty of room, without hooting.", "sharing", 20);
            return true;
        }
        return false;
    }

    // ------------------------------------------------------------------ for the renderer

    /// <summary>Flash age, flash x, y; radar on, x, y, angle; then barriers near the learner: count, and x, y, angle, length, open for each.</summary>
    private double[] RoadsideFrame()
    {
        _buf.Clear();
        _buf.Add(Math.Round(Math.Min(99, Time - _flashAt), 2)); _buf.Add(_flashPos.X); _buf.Add(_flashPos.Y);
        _buf.Add(_radar ? 1 : 0); _buf.Add(_radarPos.X); _buf.Add(_radarPos.Y); _buf.Add(_radarDir.Angle);
        int at = _buf.Count;
        _buf.Add(0);
        int n = 0;
        foreach (var e in NearEdges())
        {
            if (!e.Toll) continue;
            for (int dir = -1; dir <= 1; dir += 2)
                for (int lane = 0; lane < City.TollLanes; lane++)
                {
                    var (pos, d) = BarrierPos(e, dir, lane);
                    _barriers.TryGetValue((e.Id, dir, lane), out var b);
                    _buf.Add(pos.X); _buf.Add(pos.Y); _buf.Add(d.Angle); _buf.Add(City.TollLaneWidth);
                    _buf.Add(b == null ? 0 : b.Broken ? -1 : Math.Round(b.Open, 3));
                    n++;
                }
        }
        _buf[at] = n;
        return _buf.ToArray();
    }
}
