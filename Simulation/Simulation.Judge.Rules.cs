namespace ElDriving.Sim;

/// <summary>
/// Rules of the Décret 2-10-420 that the first examiner passes did not cover: amber lights, being overtaken,
/// stopping and parking places, rejoining traffic, motorway rules (stopping, the emergency lane, U-turns,
/// merging and leaving), passing stopped vehicles and animals, the horn out of town and at night.
/// </summary>
public sealed partial class Simulation
{
    // amber light (Art. 69)
    private int _amberNode = -1;
    private LightColor _prevLight = LightColor.Green;
    private bool _amberCouldStop;
    // being overtaken (Art. 32)
    private double _overtakenAccel;
    // stops at the kerb and in the lane (Art. 46-48), rejoining (Art. 42)
    private double _stillTime;
    // Seconds of standing still with no reason for it (traffic, a light, a pedestrian...), unbroken: a stop is judged after 8 of them.
    private double _stillFree;
    private int _stillTick, _stillFreeTick = -2;
    private bool _stopJudged, _kerbStopped;
    // motorway (Art. 152, 154)
    private int _prevEdgeId = -1;
    private bool _prevEdgeSlip, _prevEdgeMain;
    private Vec2 _prevTravelDir;
    private double _motorwayLeftLaneAt = -99, _shoulderTime, _motorwayStill;
    private bool _motorwayStopFlagged;
    // stopped vehicles passed (Art. 128)
    private readonly HashSet<int> _passedStopped = new();
    private double _hornHeld;

    private bool OneOfMotorway(Edge e) => e.Zone == Zone.Motorway || e.Slip;
    private bool MainMotorway(Edge e) => e.Zone == Zone.Motorway && !e.Slip;

    /// <summary>Continuous checks of the rules above (called from Evaluate, outside car parks).</summary>
    private void JudgeLaw(double dt, double speed)
    {
        double kmh = MathUtil.Kmh(speed);
        var h = Player.Heading;
        JudgeAmber(speed);
        JudgeBeingOvertaken(dt, speed);
        JudgeStops(dt, speed);
        JudgeMotorway(dt, speed);
        JudgeWeather(dt, speed);

        // Art. 128 / 12: slow down when passing a stopped vehicle (a bus, a taxi picking up, a breakdown): people may step out.
        foreach (var v in Vehicles)
        {
            bool stopped = IsObstacle(v) || (v.Kind is VehicleKind.Bus or VehicleKind.Taxi && v.Speed < 0.3 && v.Hazard) || v.StruckTimer > 0;
            if (!stopped) continue;
            var rel = v.Pos - Player.Pos;
            double f = Vec2.Dot(rel, h), l = Vec2.Dot(rel, h.Right);
            if (Math.Abs(f) > (v.Length + Player.Length) / 2 || Math.Abs(l) > 4.5) continue;
            if (!_passedStopped.Add(v.Id)) continue;
            double cap = CurrentZone == Zone.City ? 30 : 50;
            if (kmh > cap && v.Kind != VehicleKind.Parked)
                Fault("stopped-vehicle", Severity.Minor, $"Passed a stopped vehicle without slowing down ({kmh:0} km/h)",
                    "Approaching a stopped vehicle — a bus or taxi letting people off, a breakdown — slow down: someone may step out from in front of it.", "vulnerable", 10);
        }
        if (_passedStopped.Count > 200) _passedStopped.Clear();

        // Art. 27: never pass within 1 m of an animal.
        if (speed > 1.5)
            foreach (var p in Pedestrians)
            {
                if (!p.Animal || p.State == PedState.Done) continue;
                var rel = p.Pos - Player.Pos;
                double f = Vec2.Dot(rel, h), l = Math.Abs(Vec2.Dot(rel, h.Right));
                if (Math.Abs(f) < Player.Length / 2 && l - Player.Width / 2 - 0.4 < 1.0)
                {
                    Fault("animal-near", Severity.Serious, "Passed within 1 m of an animal",
                        "The law requires at least 1 m to the side when passing animals, riders, pedestrians and two-wheelers. A frightened animal can jump into the car.", "vulnerable", 15);
                    break;
                }
            }
    }

    // ------------------------------------------------------------------ Art. 69: amber

    private void JudgeAmber(double speed)
    {
        if (Nav.InNode >= 0 || Nav.Edge < 0) return;
        var node = City.Nodes[Nav.Toward];
        if (City.ControlFor(node, Nav.TravelDir) != ApproachControl.Light) { _prevLight = LightColor.Green; return; }
        var c = City.LightFor(node, Nav.TravelDir, Time);
        if (c == LightColor.Amber && _prevLight == LightColor.Green)
        {
            // Could the car stop at the line when the amber came on? 1 s to react, then about 4 m/s².
            double toLine = Nav.DistToBox - Player.Length / 2 - 0.6;
            double stopDist = speed * 1.0 + speed * speed / (2 * 4.0);
            _amberNode = node.Id;
            _amberCouldStop = toLine > stopDist + 1;
        }
        _prevLight = c;
    }

    /// <summary>From JudgeEnterNode: entering on amber (or at the very start of red) when stopping was easy.</summary>
    private void JudgeAmberEntry(Node node, Vec2 dirIn)
    {
        if (City.ControlFor(node, dirIn) != ApproachControl.Light || _amberNode != node.Id || node.Id == _officerNode || City.Directed?.Node == node.Id) return;
        var c = City.LightFor(node, dirIn, Time);
        bool late = c == LightColor.Amber || (c == LightColor.Red && City.RedFor(node, dirIn, Time) <= 0.6);
        if (late && _amberCouldStop)
            Fault("amber-light", Severity.Serious, "Went through on amber when you could have stopped",
                "Amber means stop — unless you are so close when it comes on that you could not stop safely. You had room to stop at the line.", "signs", 5);
        _amberNode = -1;
    }

    // ------------------------------------------------------------------ Art. 32: being overtaken

    private void JudgeBeingOvertaken(double dt, double speed)
    {
        if (Nav.Edge < 0 || Nav.InNode >= 0) { _overtakenAccel = 0; return; }
        var e = City.Edges[Nav.Edge];
        if (e.OneWay != 0 || e.Lanes >= 2 || e.Zone == Zone.Motorway) { _overtakenAccel = 0; return; }
        var h = Player.Heading;
        bool beingPassed = Vehicles.Any(v =>
        {
            if (Vec2.Dot(v.Heading, h) < 0.8 || v.Speed < speed + 0.5) return false;
            var rel = v.Pos - Player.Pos;
            double f = Vec2.Dot(rel, h), l = Vec2.Dot(rel, h.Right);
            return l < -1.4 && l > -6 && Math.Abs(f) < (v.Length + Player.Length) / 2 + 3;
        });
        if (beingPassed && (_keys & InputKeys.Up) != 0 && _accF > 0.6) _overtakenAccel += dt;
        else _overtakenAccel = Math.Max(0, _overtakenAccel - dt);
        if (_overtakenAccel > 1.2)
        {
            _overtakenAccel = 0;
            Fault("being-overtaken", Severity.Serious, "Accelerated while being overtaken",
                "When someone is overtaking you, keep to the right and do not speed up: let them get past and back in quickly.", "sharing", 20);
        }
    }

    // ------------------------------------------------------------------ Art. 46-48, 87: stopping and parking; Art. 42: rejoining

    private void JudgeStops(double dt, double speed)
    {
        if (speed < 0.2) _stillTime += dt;
        else
        {
            // Moving off again from the kerb: signal, and look (Art. 42).
            if (_kerbStopped && speed > 1)
            {
                _kerbStopped = false;
                if (!_parkPhase && !Finished)
                {
                    if (Time - _signalLeftAt > 4)
                        Fault("rejoin-signal", Severity.Minor, "Moved off from the kerb without signalling",
                            "Before rejoining the traffic after a stop, indicate LEFT, check the mirror and the blind spot, and only go if nobody has to slow for you.", "sharing", 10);
                    if (Observing && !LookedLeft(6))
                        Fault("blind-spot", Severity.Minor, "Moved off from the kerb without checking the blind spot",
                            "Look over your left shoulder before pulling out from the kerb: a scooter may be coming up beside you.", "sharing", 10);
                }
            }
            _stillTime = 0; _stopJudged = false; _stillFree = 0;
            return;
        }
        _stillTick++;
        if (_stopJudged || !_movedOff || _stillTime < 0.5 || Nav.InNode >= 0 || Nav.Edge < 0 || InCarPark || Player.Disabled || Player.EngineFailed || Finished) return;
        if (RailHolds || _officerNode >= 0 || City.Directed?.Node == Nav.Toward || HeldByPolice) return;   // waiting for a train, or where a police officer says
        var e = City.Edges[Nav.Edge];
        if (OneOfMotorway(e)) return;   // see JudgeMotorway
        // Not a stop the traffic imposes: nobody right in front, no light or sign holding us, no siren, no pedestrian crossing.
        // Pulled right in to the kerb (or onto the pavement): that is a deliberate stop wherever it is.
        double absLat = Math.Abs(Nav.LatOwn);
        double edgeGap = e.Half - (absLat + Player.Width / 2);
        bool pulledIn = edgeGap < 0.3 || Nav.Surface == Surface.Sidewalk;
        if (!pulledIn && GapAhead(out _) < 12) return;
        var toward = City.Nodes[Nav.Toward];
        var ctrl = City.ControlFor(toward, Nav.TravelDir);
        double front = Nav.DistToBox - Player.Length / 2;
        // Waiting at a light that is not green, or at a sign with traffic about: waiting, however close to the kerb.
        if (front < 15 && ctrl == ApproachControl.Light && City.LightFor(toward, Nav.TravelDir, Time) != LightColor.Green) return;
        if (front < 15 && ctrl is ApproachControl.Stop or ApproachControl.Yield or ApproachControl.PriorityRight
            && Vehicles.Any(v => v.Speed > 1 && Vec2.Dist(v.Pos, toward.Pos) < 70)) return;
        if (!pulledIn && front < 15 && ctrl is ApproachControl.Light or ApproachControl.Stop or ApproachControl.Yield or ApproachControl.PriorityRight) return;
        if (!pulledIn && toward.Roundabout && front < 15) return;
        if (Vehicles.Any(v => v.Siren && Vec2.Dist(v.Pos, Player.Pos) < 80)) return;
        if (Pedestrians.Any(p => p.State == PedState.Crossing && Vec2.Dist(p.Pos, Player.Pos) < 20)) return;
        if (e.HasNarrow) return;
        // Held up behind a vehicle (or waiting to get round it while oncoming traffic passes): not a stop.
        var hd = Player.Heading;
        if (!pulledIn && Vehicles.Any(v =>
            {
                var rel = v.Pos - Player.Pos; double f = Vec2.Dot(rel, hd), l = Math.Abs(Vec2.Dot(rel, hd.Right));
                return f > -2 && f < 30 && l < 6;
            })) return;
        // Waiting for a pedestrian and then stopping on for no reason is judged on the stop that followed, not the wait.
        _stillFree = _stillFreeTick == _stillTick - 1 ? _stillFree + dt : dt;
        _stillFreeTick = _stillTick;
        if (_stillFree < 8) return;
        _stopJudged = true;

        bool town = e.Zone == Zone.City;
        // At the kerb: the car's side within ~0.7 m of the edge of the carriageway, or in the only lane of a
        // street without a parking strip (stopping there at the edge is what the law asks).
        bool atKerb = edgeGap < 0.7 || (e.Lanes < 2 && e.OneWay == 0 && Nav.LatOwn > e.LaneOff - 0.2);
        bool leftSide = e.OneWay == 0 && Nav.LatOwn < -0.3;
        if (Nav.Surface == Surface.Sidewalk && !NearParkingSpace)
            Fault("sidewalk", Severity.Serious, "Parked on the pavement",
                "Stopping or parking on the pavement is forbidden: it belongs to pedestrians.", "vulnerable", 20);
        else if (leftSide && !(town && e.OneWay != 0))
            Fault("park-left", Severity.Minor, "Stopped on the left-hand side of the road",
                "Stop and park on the RIGHT of the carriageway; the left side is allowed only in one-way streets in town.", "sharing", 20);
        else if (!atKerb && !(_parkPhase || NearParkingSpace) && Time > _policeQuietUntil - 25)
            Fault("stop-lane", Severity.Minor, "Stopped in the traffic lane",
                "Stopping in the lane (or double-parking) blocks the traffic. Pull in to the kerb or shoulder, where stopping is allowed.", "sharing", 20);
        else _kerbStopped = true;
        if (DangerousStopPlace(e) is { } where)
            Fault("stop-danger", Severity.Serious, $"Stopped {where}",
                "Never stop or park where you are seen too late: on or near a bend, on the crest of a hill, on a bridge, in a tunnel or by a level crossing.",
                "signs", 20);

        // Distance to the junctions behind and ahead (Art. 48): 5 m (unsignalled) or 12 m (signalled) in town, 12 m elsewhere.
        var from = City.Nodes[Nav.From];
        double back = Nav.S - Player.Length / 2 - from.Box;
        double need(Node n, bool approaching)
        {
            if (n.Degree <= 2) return 0;
            if (!town) return 12;
            var c = City.ControlFor(n, approaching ? Nav.TravelDir : -Nav.TravelDir);
            bool signalled = n.Roundabout || n.Control != NodeControl.Uncontrolled;
            return signalled ? 12 : 5;
        }
        double nAhead = need(toward, true), nBack = need(from, false);
        if (front < nAhead || back < nBack)
        {
            bool ahead = front < nAhead;
            double gap = ahead ? front : back, req = ahead ? nAhead : nBack;
            Fault("park-junction", Severity.Minor, $"Stopped {Math.Max(0, gap):0} m from a junction (minimum {req:0} m)",
                town ? "In town, keep at least 5 m from a junction without signals and 12 m from a junction with signs or lights, so drivers turning in can see and be seen."
                     : "Out of town, keep at least 12 m from any junction when you stop or park.", "signs", 20);
        }
    }

    // ------------------------------------------------------------------ Art. 152, 154: motorway

    private void JudgeMotorway(double dt, double speed)
    {
        if (Nav.Edge < 0) return;
        var e = City.Edges[Nav.Edge];
        double kmh = MathUtil.Kmh(speed);
        bool main = MainMotorway(e);
        if (main && Nav.InNode < 0 && Nav.LatOwn < e.LaneOff - City.LaneWidth / 2) _motorwayLeftLaneAt = Time;

        if (e.Id != _prevEdgeId && Nav.InNode < 0)
        {
            if (_prevEdgeId >= 0)
            {
                // Joining from a slip road: at the speed of the traffic, and giving way to it.
                if (_prevEdgeSlip && main)
                {
                    var h = Player.Heading;
                    // someone coming up behind on the carriageway, who will have to brake for a slow merge
                    bool traffic = Vehicles.Any(v => Vec2.Dot(v.Heading, h) > 0.8 && Vec2.Dot(v.Pos - Player.Pos, h) is < 0 and > -150 && v.Speed > speed + 3);
                    if (traffic && kmh < 60)
                        Fault("merge-speed", Severity.Minor, $"Joined the motorway too slowly ({kmh:0} km/h)",
                            "Use the acceleration lane to reach the speed of the traffic, then merge into a gap.", "speed", 10);
                    var forced = Vehicles.FirstOrDefault(v =>
                    {
                        if (Vec2.Dot(v.Heading, h) < 0.8) return false;
                        var rel = v.Pos - Player.Pos;
                        double f = Vec2.Dot(rel, h);
                        return f < 0 && f > -30 && Math.Abs(Vec2.Dot(rel, h.Right)) < 2.5 && v.Speed > speed + 3;
                    });
                    if (forced != null)
                        Fault("merge-yield", Severity.Serious, "Forced your way onto the motorway",
                            "Traffic already on the motorway has priority: if a vehicle is coming in the right lane, wait (at the start of the lane if need be), then merge.", "priorities", 10);
                }
                // Leaving: from the right-hand lane, moved over before the exit.
                if (_prevEdgeMain && e.Slip && Time - _motorwayLeftLaneAt < 4)
                    Fault("exit-lane", Severity.Minor, "Left the motorway from the left-hand lane",
                        "Move to the right-hand lane well before the exit, and finish the move before the exit signs.", "sharing", 10);
            }
            _prevEdgeId = e.Id; _prevEdgeSlip = e.Slip; _prevEdgeMain = main;
            _prevTravelDir = Nav.TravelDir;
        }
        else if (Nav.InNode < 0 && OneOfMotorway(e) && Vec2.Dot(Nav.TravelDir, _prevTravelDir) < -0.5)
        {
            Fault("motorway-uturn", Severity.Eliminatory, "Turned round on the motorway",
                "U-turns, reversing and crossing the central reservation are forbidden on the motorway. Missed your exit? Take the next one.", "signs", 30);
            _prevTravelDir = Nav.TravelDir;
        }
        if (!OneOfMotorway(e)) { _motorwayStill = 0; _shoulderTime = 0; return; }

        // Driving on the emergency lane (hard shoulder).
        if (main && Nav.InNode < 0 && speed > 2 && !PoliceOrder && !Player.EngineFailed && Time > _policeQuietUntil - 30 && Nav.LatOwn > e.LaneOff + City.LaneWidth / 2 + 0.3)
        {
            _shoulderTime += dt;
            if (_shoulderTime > 1.5)
            {
                _shoulderTime = -10;
                Fault("emergency-lane", Severity.Serious, "Drove on the emergency lane",
                    "The hard shoulder (bande d'arrêt d'urgence) is for emergencies only: never drive on it.", "signs", 20);
            }
        }
        else if (_shoulderTime > 0) _shoulderTime = 0;

        // Stopping on the motorway (carriageway, shoulder or slip road) when nothing forces you to.
        if (speed < 0.3 && !Player.Disabled && !Player.EngineFailed && !HeldByPolice && GapAhead(out _) > 15)
        {
            _motorwayStill += dt;
            if (_motorwayStill > 5 && !_motorwayStopFlagged)
            {
                _motorwayStopFlagged = true;
                Fault("motorway-stop", Severity.Serious, "Stopped on the motorway",
                    "Stopping or parking on the motorway — even on the hard shoulder — is forbidden except in absolute necessity (a breakdown).", "signs", 30);
            }
        }
        else { _motorwayStill = 0; if (speed > 3) _motorwayStopFlagged = false; }
    }

    // ------------------------------------------------------------------ Art. 43-44: the horn

    /// <summary>Called on every tick with the horn state (from JudgeInputs).</summary>
    private void JudgeHornHeld(bool horn, double dt)
    {
        _hornHeld = horn ? _hornHeld + dt : 0;
        if (_hornHeld > 2.5)
        {
            _hornHeld = -999;
            Fault("horn-long", Severity.Minor, "Long blast of the horn",
                "Prolonged use of the horn is forbidden: a short tap is enough to warn.", "sharing", 30);
        }
    }

    /// <summary>Is there a reason to sound the horn: an immediate danger (Art. 43)?</summary>
    private bool HornDanger()
    {
        var h = Player.Heading;
        return Vehicles.Any(v =>
        {
            var rel = v.Pos - Player.Pos; double f = Vec2.Dot(rel, h), d = rel.Length;
            if (d > 25 || f < -3) return false;
            return Vec2.Dot(v.Heading, h) < 0.7 && v.Speed > 1 || v.Erratic != ErraticMode.None || Math.Abs(v.LatVel) > 0.6;
        }) || Pedestrians.Any(p => p.State == PedState.Crossing && Vec2.Dist(p.Pos, Player.Pos) < 25 && (p.Jaywalk || p.Reckless || p.Animal));
    }
}
