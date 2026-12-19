namespace ElDriving.Sim;

/// <summary>
/// Rules that belong to a place on the road: the approach to a crest or a level crossing (Art. 12), groups of
/// pedestrians (Art. 13), road works and their flagman (Art. 89–92), tunnels (Art. 96–99), and the courtesy owed by a
/// wide vehicle on a narrow road (Art. 33).
/// </summary>
public sealed partial class Simulation
{
    private double _tunnelDark, _tunnelStill, _worksFast, _wideHeldUp;
    private int _tunnelPraised = -1, _worksPraised = -1;
    private readonly Dictionary<int, double> _tunnelAlong = new();
    private readonly HashSet<int> _groupsJudged = new(), _wideMet = new();
    private bool _wideHugged;
    private double _widePraisedAt = -99;

    /// <summary>The flagman at the road works ahead, if one is out.</summary>
    private Pedestrian? _flagman;
    private int _flagmanEdge = -1, _flagmanFrom = -1;
    private bool _flagmanStop, _flagmanWaited;
    private double _flagmanSince;

    private void JudgePlaces(double dt)
    {
        DrillManoeuvres(dt);
        if (!Finished) JudgeRoadside(dt);
        if (Finished || Nav.Edge < 0) return;
        var e = City.Edges[Nav.Edge];
        double speed = Player.Speed, kmh = MathUtil.Kmh(speed);
        JudgeApproaches(e, kmh);
        JudgeTunnel(e, dt, speed);
        JudgeWorks(e, dt, kmh);
        JudgePedestrianGroups(kmh);
        JudgeWideVehicle(e, dt, speed);
        JudgeCyclistsOnTurn();
        if (VehicleTarget > 0) MaintainCyclists(dt);
    }

    // ------------------------------------------------------------------ Art. 12: crests and level crossings

    private void JudgeApproaches(Edge e, double kmh)
    {
        if (Nav.InNode >= 0 || e.Zone is Zone.City or Zone.Motorway) return;
        // A blind crest ahead on a two-way road: whoever comes over the top is met head on.
        if (e.OneWay == 0 && kmh > 75 && CrestAhead())
            Fault("crest-speed", Severity.Minor, $"Came up to a blind crest at {kmh:0} km/h",
                "Near the top of a hill you cannot see what is beyond it: slow down, keep well to the right and be ready to stop.", "speed", 30);
        // A level crossing ahead: slow enough to stop if the lights start to flash.
        if (City.LevelCrossing(e))
        {
            double ahead = e.Length / 2 - Nav.S;
            if (ahead > 5 && ahead < 50 && kmh > 55)
                Fault("rail-approach", Severity.Minor, $"Approached the level crossing at {kmh:0} km/h",
                    "Approach a level crossing at a moderate speed, ready to stop if the lights flash or the barriers come down. Never overtake near it.", "signs", 30);
        }
    }

    /// <summary>The road climbs to a top within the next 50 m and drops away beyond it.</summary>
    private bool CrestAhead()
    {
        var hd = Nav.TravelDir;
        double h0 = City.HeightAt(Player.Pos, hd);
        for (int d = 10; d <= 50; d += 10)
        {
            double h = City.HeightAt(Player.Pos + hd * d, hd), beyond = City.HeightAt(Player.Pos + hd * (d + 35), hd);
            if (h > h0 + 0.8 && h > beyond + 1.5) return true;
        }
        return false;
    }

    // ------------------------------------------------------------------ Art. 96–99: tunnels

    private bool InTunnel(Edge e) => Nav.InNode < 0 && e.Tunnel && Nav.S > City.PortalS && e.Length - Nav.S > City.PortalS;

    private void JudgeTunnel(Edge e, double dt, double speed)
    {
        if (!InTunnel(e)) { _tunnelDark = _tunnelStill = 0; _tunnelAlong.Clear(); return; }
        // Dipped headlights on, whatever the time of day.
        if (!Player.Lights) _tunnelDark += dt; else _tunnelDark = 0;
        if (_tunnelDark > 2)
            Fault("tunnel-lights", Severity.Minor, "No headlights in the tunnel",
                "In a tunnel, switch on the dipped headlights (L) even by day: to see, and above all to be seen.", "weather", 60);
        else if (Player.Lights && _tunnelPraised != e.Id && Nav.S > e.Length / 2 - 5 && Nav.S < e.Length / 2 + 5)
        {
            _tunnelPraised = e.Id;
            Pass("tunnel-lights", "Headlights on in the tunnel", "Dipped headlights on through the tunnel: you see and you are seen.", "weather");
        }

        // No stopping, except in an emergency or in a queue.
        if (speed < 0.3 && !Player.EngineFailed && !Player.Disabled && GapAhead(out _) > 15) _tunnelStill += dt; else _tunnelStill = 0;
        if (_tunnelStill > 4)
        {
            _tunnelStill = -60;
            Fault("tunnel-stop", Severity.Serious, "Stopped in the tunnel",
                "Stopping in a tunnel is forbidden except for a breakdown or a queue: there is nowhere for the others to go.", "signs", 60);
        }

        // No overtaking: a vehicle going our way that was ahead and is now behind.
        var hd = Player.Heading;
        foreach (var v in Vehicles)
        {
            if (v.Speed < 1 || Vec2.Dot(v.Heading, hd) < 0.7 || Vec2.Dist(v.Pos, Player.Pos) > 25) { _tunnelAlong.Remove(v.Id); continue; }
            double along = Vec2.Dot(v.Pos - Player.Pos, hd);
            if (_tunnelAlong.TryGetValue(v.Id, out var was) && was > 1 && along < -1)
                Fault("tunnel-overtake", Severity.Serious, "Overtook in the tunnel",
                    "Overtaking is forbidden in a tunnel with one lane each way: there is no room to get out of trouble.", "sharing", 20);
            _tunnelAlong[v.Id] = along;
        }
    }

    // ------------------------------------------------------------------ Art. 89–92: road works

    /// <summary>The works speed limit on this kind of road (the yellow-backed signs before the works).</summary>
    public static int WorksLimit(Edge e) => e.Zone == Zone.City ? 30 : 50;

    /// <summary>Where the works section of the current edge begins and ends, in the learner's direction of travel.</summary>
    private (double n0, double n1) WorksSpan(Edge e) =>
        Nav.From == e.A ? (e.Narrow0, e.Narrow1) : (e.Length - e.Narrow1, e.Length - e.Narrow0);

    private void JudgeWorks(Edge e, double dt, double kmh)
    {
        UpdateFlagman(e);
        if (!e.Works || Nav.InNode >= 0) { _worksFast = 0; return; }
        var (n0, n1) = WorksSpan(e);
        bool inZone = Nav.S > n0 - 22 && Nav.S < n1 + 4;
        if (!inZone) { _worksFast = 0; return; }
        int limit = Math.Min(WorksLimit(e), LimitFor(e));
        CurrentLimit = limit;
        _worksFast = kmh > limit + 5 ? _worksFast + dt : 0;
        if (_worksFast > 1.5)
        {
            _worksFast = -30;
            Fault("works-speed", Severity.Minor, $"{kmh:0} km/h through the road works (limit {limit})",
                "Temporary signs at road works are obeyed like any other: slow to the limit shown, there are people working behind the cones.", "signs", 30);
        }
        if (Nav.S > n1 && _worksPraised != e.Id)
        {
            _worksPraised = e.Id;
            CurrentLimit = LimitFor(e);
            if (!FaultSinceTime(Time - 15, "works-speed", "collision"))
                Pass("works", "Through the road works carefully", "You slowed down for the temporary signs and kept clear of the works.", "signs");
        }
    }

    private bool FaultSinceTime(double since, params string[] codes) =>
        Events.Any(ev => ev.Time >= since && ev.Severity >= Severity.Minor && codes.Any(c => ev.Code.StartsWith(c)));

    /// <summary>
    /// A flagman with a STOP / GO paddle at the start of the works, on the learner's side: STOP while somebody comes
    /// through the single lane the other way. He is obeyed before the signs (Art. 92).
    /// </summary>
    private void UpdateFlagman(Edge e)
    {
        // Out of sight: send him home.
        if (_flagman != null && (Nav.Edge != _flagmanEdge || Nav.From != _flagmanFrom) && Vec2.Dist(_flagman.Pos, Player.Pos) > 90)
        {
            Pedestrians.Remove(_flagman); _flagman = null; _flagmanEdge = -1;
        }
        if (Nav.InNode >= 0 || !e.Works || !e.Flagman) return;
        var (n0, n1) = WorksSpan(e);
        var dir = Nav.TravelDir; var from = City.Nodes[Nav.From].Pos;
        if (_flagman == null && Nav.S < n0 - 20 && n0 - Nav.S < 140)
        {
            var at = from + dir * (n0 - 3) + dir.Right * (e.Half + 0.9);
            _flagman = Officer(at, -dir, OfficerArmUp);
            (_flagmanEdge, _flagmanFrom, _flagmanStop, _flagmanWaited, _flagmanSince) = (e.Id, Nav.From, true, false, Time);
        }
        if (_flagman == null || _flagmanEdge != e.Id) return;

        // Somebody in the single lane, or about to enter it from the far end: STOP. Held a moment either way.
        bool coming = Vehicles.Any(v =>
        {
            if (Vec2.Dot(v.Heading, dir) > -0.5) return false;
            double s = Vec2.Dot(v.Pos - from, dir);
            return s > n0 - 4 && s < n1 + 35 && Math.Abs(Vec2.Dot(v.Pos - from, dir.Right)) < e.Half + 1;
        });
        bool front = Nav.S + Player.Length / 2 > n0 - 2;   // already up to him: let him through
        bool stop = coming && !front;
        if (stop != _flagmanStop && Time - _flagmanSince > 3) { _flagmanStop = stop; _flagmanSince = Time; }
        _flagman.Outfit = _flagmanStop ? OfficerArmUp : OfficerArmsOut;
        _flagman.Heading = -dir;

        if (_flagmanStop && Player.Speed < 0.5 && Nav.S < n0) _flagmanWaited = true;
        // Past him while he shows STOP.
        if (_flagmanStop && Nav.S + Player.Length / 2 > n0 + 2 && Nav.S < n0 + 10 && Player.Speed > 1)
            Fault("flagman", Severity.Eliminatory, "Drove past the flagman's STOP",
                "At road works the flagman's paddle overrides the signs: on the red STOP side, wait before him until he turns it to the green side.", "signs", 60);
        if (!_flagmanStop && _flagmanWaited && Nav.S > n1)
        {
            _flagmanWaited = false;
            Pass("flagman", "Waited for the flagman", "You stopped at the STOP paddle and went through the works once he showed GO.", "signs");
        }
    }

    // ------------------------------------------------------------------ Art. 13: groups of pedestrians

    private void JudgePedestrianGroups(double kmh)
    {
        var hd = Player.Heading;
        var near = new List<Pedestrian>();
        foreach (var p in Pedestrians)
        {
            if (p.Animal || p.Outfit is >= 7 and <= 13 || p.State == PedState.Done) continue;
            var rel = p.Pos - Player.Pos;
            double ahead = Vec2.Dot(rel, hd), side = Math.Abs(Vec2.Dot(rel, hd.Right));
            if (ahead < -2 || ahead > 18 || side > 7) continue;
            if (City.Locate(p.Pos).Surface is Surface.Sidewalk or Surface.Building or Surface.Lot) continue;   // on the pavement, out of the way
            near.Add(p);
        }
        if (near.Count < 3) return;
        // Three or more walking together.
        var group = near.Where(p => near.Count(q => Vec2.Dist(p.Pos, q.Pos) < 5) >= 3).ToList();
        if (group.Count < 3) return;
        int key = group.Min(p => p.Id);
        if (!_groupsJudged.Add(key)) return;
        if (kmh > 35)
            Fault("pedestrian-group", Severity.Minor, $"Passed a group of pedestrians at {kmh:0} km/h",
                "When you pass a group of pedestrians, a procession or a column walking on the road, slow to 30 km/h and leave them plenty of room.", "vulnerable", 20);
        else
            Pass("pedestrian-group", "Slowed for the group of pedestrians", "You passed the group walking on the road at walking-group speed, with room to spare.", "vulnerable");
    }

    // ------------------------------------------------------------------ Art. 33: a wide vehicle on a narrow road

    private bool WideLearner => Player.Profile.Heavy || Player.Model is CarModel.Truck or CarModel.Minibus;

    private void JudgeWideVehicle(Edge e, double dt, double speed)
    {
        if (!WideLearner || Nav.InNode >= 0 || e.OneWay != 0 || e.Lanes > 1 || e.Zone == Zone.Motorway) { _wideHeldUp = 0; return; }
        bool narrow = e.Half < 3.6 || e.HasNarrow || e.Zone == Zone.Mountain;
        double rightGap = e.Half - (Nav.LatOwn + Player.Width / 2);
        bool hugging = rightGap < 0.6;
        if (hugging) _wideHugged = true;
        var hd = Player.Heading;

        // Meeting oncoming traffic on a narrow road: keep right in, slow down, stop if need be.
        if (narrow)
            foreach (var v in Vehicles)
            {
                if (Vec2.Dot(v.Heading, hd) > -0.6 || v.Speed < 1) continue;
                var rel = v.Pos - Player.Pos;
                double ahead = Vec2.Dot(rel, hd), side = Math.Abs(Vec2.Dot(rel, hd.Right));
                if (ahead < 8 || ahead > 18 || side > 6 || !_wideMet.Add(v.Id)) continue;
                if (!hugging && speed > 6)
                    Fault("wide-vehicle", Severity.Minor, "Did not make room for the oncoming vehicle",
                        "Driving a wide vehicle on a narrow road, move right over and slow down, or stop, to let oncoming traffic pass.", "sharing", 20);
                else if (Time - _widePraisedAt > 90)
                {
                    _widePraisedAt = Time;
                    Pass("wide-vehicle", "Made room on the narrow road", "You kept your wide vehicle right over and slowed down so the oncoming driver could pass.", "sharing");
                }
            }

        // Holding up a queue: let the faster ones by (pull right, ease off) where they can overtake.
        bool tailed = Vehicles.Any(v =>
        {
            var rel = v.Pos - Player.Pos;
            double back = -Vec2.Dot(rel, hd);
            return back > 3 && back < 30 && Math.Abs(Vec2.Dot(rel, hd.Right)) < 2.5 && Vec2.Dot(v.Heading, hd) > 0.8;
        });
        bool slow = MathUtil.Kmh(speed) < LimitFor(e) - 20;
        if (tailed && slow && !e.NoOvertake) { if (_wideHeldUp == 0) _wideHugged = false; _wideHeldUp += dt; }
        else _wideHeldUp = 0;
        if (_wideHeldUp > 40)
        {
            _wideHeldUp = 0;
            if (!_wideHugged)
                Fault("wide-let-pass", Severity.Minor, "Held up the traffic behind",
                    "Driving a slow or wide vehicle, keep right over (and ease off) where the road allows, so the faster vehicles queued behind can overtake.", "sharing", 60);
            else if (Time - _widePraisedAt > 90)
            {
                _widePraisedAt = Time;
                Pass("wide-let-pass", "Let the traffic behind overtake", "You kept right over so the vehicles behind could get past your slow vehicle.", "sharing");
            }
        }
        if (_wideMet.Count > 64) _wideMet.Clear();
    }
}
