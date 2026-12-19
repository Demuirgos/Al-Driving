namespace ElDriving.Sim;

/// <summary>The examiner's competence grid: every fault and good decision belongs to one line of it.</summary>
public enum Competence { Observation, Signalling, Speed, Position, Priorities, Control, Vulnerable, Safety, Manoeuvres }

/// <summary>Measurements the examiner keeps through the drive, for the report.</summary>
public sealed class DriveStats
{
    public double MovingTime, OverLimitTime, MaxKmh;
    public int Turns, TurnsSignalled, SignalsLate, SignalsWrong;
    public int Junctions, JunctionsObserved, LaneChanges, LaneChangesChecked;
    public bool ObservationJudged;
    public int HarshBrakes, HardCorners, Overtakes;
    public double MaxLatAcc, MaxBrake, MinTimeGap = double.MaxValue;
    public double LatSqSum, LatSamples;
    /// <summary>Root-mean-square distance from the centre of the lane on ordinary roads, m.</summary>
    public double LaneRms => LatSamples > 0 ? Math.Sqrt(LatSqSum / LatSamples) : 0;
    public double OverLimitShare => MovingTime > 0 ? OverLimitTime / MovingTime : 0;
}

/// <summary>
/// The finer half of the examiner (the "live judge"): where the learner looks, how and when they signal,
/// how smoothly they handle the car, where they stop, which lane they use, how much room they give and
/// whether they anticipate. Works alongside the rule checks in Simulation.Eval.cs.
/// </summary>
public sealed partial class Simulation
{
    public DriveStats Stats { get; } = new();

    // what the learner does with their eyes and hands
    private double _lookLeftAt = -99, _lookRightAt = -99, _cockpitSince = -1;
    private double _signalOnAt = -99, _signalOnDist;
    private int _prevSignal;
    private bool _signalLeftOnFlagged, _hornPrev, _movedOff;

    // the approach to the next junction
    private int _jNode = -1;
    private double _kmhAt10 = -1, _stopFront = 999, _minSpeedNearLine = 99;
    private bool _entryMulti, _entryLaneLeft;
    private int _enterSignal;
    private double _enterSignalOnAt = -99, _enterTime;
    private double _exitTime = -99;
    private bool _exitTwoWay;

    // continuous measurements
    private double _accF, _latF, _slipF;
    private double _brakeTime, _cornerTime, _straddleTime, _centreTime, _cutTime, _slowTime;
    private double _crossStopTime, _boxStopTime, _queueTime, _rollBack, _reverseRun;
    private double _latMean, _latVar;
    private int _latEdge = -1;
    private double _lastLaneChangeAt = -99;
    private double _gapTime;
    private bool _pullOutNearCrossing;
    private readonly Dictionary<int, double> _alongsideGap = new();

    /// <summary>Observation can only be judged from the driver's seat, where the learner can turn their head.</summary>
    private bool Observing => _cockpitSince >= 0 && (Time - _cockpitSince > 1.5 || _cockpitSince < 0.1);

    public static Competence CompetenceOf(string code)
    {
        if (code.StartsWith("hit-ped") || code.StartsWith("pedestrian") || code is "school" or "animals" or "horn" or "close-pass" or "animal-near" or "stopped-vehicle"
            or "zebra-approach" or "crosswalk-stop" or "jaywalker" or "lot-speed" or "cyclist") return Competence.Vulnerable;
        if (code is "breakdown-lane" or "breakdown-place" or "no-triangle" or "triangle-left" or "tunnel-lights" or "fog-lamps" or "flash-held") return Competence.Safety;
        if (code is "stop-danger" or "tunnel-stop" or "wide-vehicle" or "wide-let-pass") return Competence.Position;
        if (code is "crest-speed" or "rail-approach" or "works-speed") return Competence.Speed;
        if (code is "tunnel-overtake") return Competence.Manoeuvres;
        // Speed bumps, cameras, toll plazas, grand taxis and carts (Simulation.Roadside.cs).
        if (code is "bump-speed" or "camera-speed" or "speed-camera" or "radar" or "toll-speed") return Competence.Speed;
        if (code is "toll-lane") return Competence.Position;
        if (code is "toll-merge") return Competence.Observation;
        if (code is "toll-merge-signal") return Competence.Signalling;
        if (code is "toll-barrier" or "toll-paid") return Competence.Priorities;
        if (code is "horn-cart" or "cart-turn") return Competence.Vulnerable;
        if (code is "grand-taxi") return Competence.Manoeuvres;
        if (code is "flagman") return Competence.Priorities;
        if (code is "park-junction" or "park-left" or "stop-lane") return Competence.Position;
        if (code.StartsWith("park")) return Competence.Manoeuvres;
        if (code.StartsWith("collision")) return Competence.Control;
        return code switch
        {
            "observation" or "blind-spot" or "moving-off" => Competence.Observation,
            "signal" or "signal-late" or "signal-wrong" or "signal-left-on" or "lane-signal" or "overtake-signal" or "rejoin-signal" => Competence.Signalling,
            "speeding" or "bend-speed" or "roundabout-speed" or "approach-speed" or "too-slow" or "tailgating" or "queue-gap" or "distance" or "merge-speed" or "weather-speed" or "wet-speed" or "weather" => Competence.Speed,
            "sidewalk" or "wrong-side" or "line" or "keep-right" or "straddle" or "centre" or "cut-corner" or "turn-lane" or "weaving" or "one-way" or "emergency-lane" or "exit-lane" => Competence.Position,
            "stop" or "red-light" or "officer" or "yield" or "priority-right" or "box" or "box-block" or "roundabout-yield" or "left-turn" or "narrow"
                or "hesitation" or "stop-line" or "stop-position" or "priority-taken" or "emergency" or "oncoming" or "obstacle" or "amber-light" or "merge-yield" => Competence.Priorities,
            "harsh-brake" or "corner-speed" or "skid" or "rollback" or "reverse-road" or "disabled" or "bike-fall" or "passengers" or "stalled" or "brake-fade" or "air-low" or "neutral" => Competence.Control,
            "seatbelt" or "helmet" or "lights" or "no-lights" or "horn-town" or "horn-long" or "motorway-stop" or "motorway-uturn" or "police-refused" or "police-lane" => Competence.Safety,
            "overtake" or "undertake" or "cut-in" or "overtake-crossing" or "being-overtaken" or "cut-in-calm" => Competence.Manoeuvres,
            _ when code.StartsWith("anticipated") || code is "red-runner" => Competence.Priorities,
            _ => Competence.Priorities
        };
    }

    // ------------------------------------------------------------------ inputs (every tick, before the physics)

    private void JudgeInputs(InputKeys keys, double dt)
    {
        bool cockpit = keys.HasFlag(InputKeys.Cockpit);
        if (cockpit && _cockpitSince < 0) _cockpitSince = Time;
        else if (!cockpit) _cockpitSince = -1;
        if (Observing) Stats.ObservationJudged = true;
        if (keys.HasFlag(InputKeys.LookLeft)) _lookLeftAt = Time;
        if (keys.HasFlag(InputKeys.LookRight)) _lookRightAt = Time;

        if (Player.Signal != _prevSignal)
        {
            if (Player.Signal != 0) { _signalOnAt = Time; _signalOnDist = DistanceDriven; _signalLeftOnFlagged = false; }
            _prevSignal = Player.Signal;
        }
        bool horn = keys.HasFlag(InputKeys.Horn);
        if (horn && !_hornPrev) JudgeHorn();
        _hornPrev = horn;
        JudgeHornHeld(horn, dt);
    }

    private bool LookedLeft(double within) => Time - _lookLeftAt < within;
    private bool LookedRight(double within) => Time - _lookRightAt < within;

    // ------------------------------------------------------------------ junctions

    /// <summary>On entering a junction box (before the rule checks of OnEnterNode).</summary>
    private void JudgeEnterNode(Node node, Vec2 dirIn)
    {
        _enterSignal = Player.Signal;
        _enterSignalOnAt = _signalOnAt;
        _enterTime = Time;
        JudgeAmberEntry(node, dirIn);
        var ctrl = City.ControlFor(node, dirIn);
        bool giveWay = node.Roundabout || ctrl is ApproachControl.Stop or ApproachControl.Yield or ApproachControl.PriorityRight;
        if (!giveWay) return;

        // Look before you go: left (and right) at a junction where you must give way; left at a roundabout.
        Stats.Junctions++;
        if (Observing)
        {
            bool left = LookedLeft(8), right = LookedRight(8);
            bool ok = node.Roundabout ? left : left && right;
            if (ok)
            {
                Stats.JunctionsObserved++;
                if (Stats.JunctionsObserved == 1)
                    Pass("observation", "Looked both ways before the junction",
                        "You turned your head to check the roads you had to give way to before entering. Keep doing it at every junction.", "priorities");
            }
            else
            {
                string missed = node.Roundabout ? "left, along the ring" : !left && !right ? "left and right" : !left ? "left" : "right";
                Fault("observation", _sawPriorityVehicle ? Severity.Serious : Severity.Minor, $"Did not look {missed} before entering the junction",
                    node.Roundabout
                        ? "Traffic on the roundabout comes from your left: turn your head to the left before entering (in the driver's seat: mouse or J)."
                        : "Where you must give way, look left, right and left again before you enter, turning your head (mouse, or J / L). " +
                          "An examiner watches your head, not just the car.", "priorities", 5);
            }
        }

        // Approach speed: arriving so fast that giving way would have been impossible.
        if (_jNode == node.Id && _kmhAt10 > 0 && !node.Roundabout)
        {
            double cap = ctrl == ApproachControl.PriorityRight ? 25 : 30;
            if (_kmhAt10 > cap && !RecentFault("yield", "priority-right", "stop"))
                Fault("approach-speed", Severity.Minor, $"Approached the junction too fast ({_kmhAt10:0} km/h at 10 m)",
                    ctrl == ApproachControl.PriorityRight
                        ? "At a junction with priority to the right, come in slowly enough to stop for anyone arriving from your right (about 20 km/h)."
                        : "Where you must give way, slow down early so you can stop at the line if the road is not clear.", "priorities", 10);
        }

        // STOP: the stop must be at the line, where you can see. Stopping far back and rolling over the line does not count.
        if (ctrl == ApproachControl.Stop && _jNode == node.Id && _stopFront < 999 && _stopFront > 7 && _minSpeedNearLine > 1.5
            && !RecentFault("stop"))
            Fault("stop-position", Severity.Minor, $"Stopped {_stopFront:0} m before the STOP line, then rolled over it",
                "Stop with the front of the car at the line, where you can see the other road; if you stop further back, move up and stop again.", "signs", 10);
    }

    /// <summary>On leaving a junction box (before OnExitNode cancels the indicator).</summary>
    private void JudgeExitNode(Node node, Edge edge, Vec2 dirOut)
    {
        _exitTime = Time;
        bool multiOut = edge.Zone == Zone.Motorway || edge.Lanes >= 2;
        // Only after a real turn: passing a joint in the road (while overtaking, say) is not a corner.
        _exitTwoWay = edge.OneWay == 0 && !multiOut && Nav.EnteredFromEdge >= 0 && Math.Abs(Vec2.Dot(Nav.EnteredDir, dirOut)) < 0.7;
        if (node.Roundabout || Nav.EnteredFromEdge < 0 || _parkPhase) return;
        var dirIn = Nav.EnteredDir;
        double dot = Vec2.Dot(dirIn, dirOut);
        if (Math.Abs(dot) < 0.5)
        {
            bool right = Vec2.Cross(dirIn, dirOut) > 0;
            int want = right ? 1 : -1;
            Stats.Turns++;
            if (_enterSignal == -want)
            {
                Stats.SignalsWrong++;
                Fault("signal-wrong", Severity.Serious, $"Misleading signal: indicated {(right ? "left" : "right")}, turned {(right ? "right" : "left")}",
                    "A wrong indicator is worse than none: drivers and pedestrians act on it. Check the indicator matches your turn.", "sharing", 5);
            }
            else if (_enterSignal == want || (right ? _enterSignalRight : _enterSignalLeft))
            {
                Stats.TurnsSignalled++;
                double lead = _enterTime - _enterSignalOnAt;
                if (_enterSignal == want && lead >= 0 && lead < 1.5)
                {
                    Stats.SignalsLate++;
                    Fault("signal-late", Severity.Minor, $"Signalled too late ({lead:0.0} s before turning)",
                        "Indicate early — about 3 seconds, or 30 m in town, before the turn — so others can anticipate, and before you slow down.", "sharing", 5);
                }
            }
            // The right lane of a multi-lane road for right turns, the left lane for left turns.
            if (_entryMulti && !_parkPhase)
            {
                if (!right && !_entryLaneLeft)
                    Fault("turn-lane", Severity.Minor, "Turned left from the right-hand lane",
                        "On a road with two lanes your way, move into the left lane well before turning left (signal, mirror, blind spot).", "sharing", 10);
                else if (right && _entryLaneLeft)
                    Fault("turn-lane", Severity.Minor, "Turned right from the left-hand lane",
                        "To turn right, be in the right-hand lane before the junction: cutting across the other lane is dangerous.", "sharing", 10);
            }
        }
        else if (dot > 0.8 && _enterSignal != 0 && node.Degree >= 3 && Time - _enterSignalOnAt < 20)
        {
            Stats.SignalsWrong++;
            Fault("signal-wrong", Severity.Minor, $"Misleading signal: indicated {(_enterSignal < 0 ? "left" : "right")} but went straight on",
                "Someone waiting to pull out may have trusted your indicator. Only indicate for the turn you are about to make.", "sharing", 8);
        }
    }

    private bool RecentFault(params string[] codes)
    {
        foreach (var c in codes) if (_lastFault.TryGetValue(c, out var t) && Time - t < 2) return true;
        return false;
    }

    // ------------------------------------------------------------------ continuous judging

    /// <summary>Car handling, everywhere (car parks included).</summary>
    private double _comfortTime;
    private void JudgeControl(double dt, double speed)
    {
        var p = Player;
        double k = Math.Min(1, dt * 6);
        _accF += (p.LongAcc - _accF) * k;
        _latF += (p.LatAcc - _latF) * k;
        _slipF += (p.Slip - _slipF) * k;
        bool knocked = Time - p.Damage.LastHitTime < 2;
        double kmh = MathUtil.Kmh(speed);
        if (speed > 0.5) Stats.MovingTime += dt;
        Stats.MaxKmh = Math.Max(Stats.MaxKmh, kmh);
        if (!knocked) { Stats.MaxLatAcc = Math.Max(Stats.MaxLatAcc, Math.Abs(_latF)); Stats.MaxBrake = Math.Max(Stats.MaxBrake, -_accF); }

        // First move-off: a look over the left shoulder for traffic coming up behind.
        if (!_movedOff && speed > 1)
        {
            _movedOff = true;
            if (Observing && !LookedLeft(6))
                Fault("moving-off", Severity.Minor, "Moved off without checking the blind spot",
                    "Before moving off: mirrors, then a look over your LEFT shoulder (J, or the mouse) for a car or scooter coming up beside you.", "safety", 30);
        }

        // Harsh braking that no hazard explains: poor anticipation.
        if (_accF < -6.0 && speed > 2 && !knocked)
        {
            _brakeTime += dt;
            if (_brakeTime > 0.25 && _brakeTime - dt <= 0.25)
            {
                Stats.HarshBrakes++;
                if (!HazardAhead(40))
                    Fault("harsh-brake", Severity.Minor, $"Braked harshly with nothing in the way ({-_accF:0.0} m/s²)",
                        "Look far ahead and read the road: ease off and brake progressively. A late, hard stop surprises the driver behind you.", "speed", 25);
            }
        }
        else _brakeTime = 0;

        // Passengers, some of them standing, feel every movement.
        if (p.Profile.Passengers && speed > 2 && !knocked && (_accF < -3.0 || Math.Abs(_latF) > 2.6))
        {
            _comfortTime += dt;
            if (_comfortTime > 0.35 && !HazardAhead(40))
                Fault("passengers", Severity.Minor, "Passengers thrown about",
                    "People are standing in the bus. Brake early and gently, on the retarder first, and take turns slowly.", "speed", 25);
        }
        else _comfortTime = 0;

        // Cornering: too fast round a turn, or a skid.
        if (speed > 4 && !knocked)
        {
            if (_slipF > 0.6)
                Fault("skid", Severity.Serious, "Lost grip: the vehicle skidded",
                    "The tyres slid. Brake before the bend, in a straight line, and keep steering and pedals smooth.", "speed", 15);
            // A tall, loaded vehicle shifts its load or tips long before its tyres slide.
            if (Math.Abs(_latF) > (p.Profile.Heavy ? 3.5 : 5.0))
            {
                _cornerTime += dt;
                if (_cornerTime > 0.3 && _cornerTime - dt <= 0.3)
                {
                    Stats.HardCorners++;
                    Fault("corner-speed", Severity.Minor, $"Took the turn too fast ({Math.Abs(_latF) / 9.81:0.00} g, {kmh:0} km/h)",
                        "Slow down before turning so the car stays balanced: about 15–20 km/h into a town junction.", "speed", 15);
                }
            }
            else _cornerTime = 0;
        }

        // Rolling backwards on a slope (not reversing on purpose).
        if (p.U < -0.25 && p.Gear >= 0 && ((_keys & InputKeys.Down) == 0 || p.Transmission != Transmission.Automatic))
        {
            _rollBack += -p.U * dt;
            if (_rollBack > 0.6)
            {
                bool behind = Vehicles.Any(v =>
                {
                    var rel = v.Pos - p.Pos; double f = Vec2.Dot(rel, p.Heading);
                    return f < 0 && f > -(v.Length / 2 + p.Length / 2 + 4) && Math.Abs(Vec2.Dot(rel, p.Heading.Right)) < 2;
                });
                if (Fault("rollback", behind ? Severity.Serious : Severity.Minor, behind ? "Rolled back towards the car behind" : "Rolled backwards on the slope",
                    "On a hill, hold the car with the brake (or the handbrake, Space) and only release it as the engine pulls.", "basics", 15))
                    _rollBack = 0;
            }
        }
        else if (p.U > 0) _rollBack = 0;

        // Reversing along the road, away from any parking manoeuvre.
        bool parking = InCarPark || NearParkingSpace || _parkPhase || ReversingTask;
        if (p.Gear < 0 && p.U < -0.5 && !parking) _reverseRun += -p.U * dt;
        else if (p.U >= 0) _reverseRun = 0;
        if (_reverseRun > 15)
        {
            _reverseRun = 0;
            bool motorway = CurrentZone == Zone.Motorway;
            Fault("reverse-road", motorway ? Severity.Eliminatory : Severity.Serious,
                motorway ? "Reversed on the motorway" : "Reversed a long way along the road",
                motorway ? "Reversing (and U-turns) on the motorway are forbidden: if you miss an exit, take the next one."
                         : "Reverse only over short distances, slowly, looking behind. If you missed a turn, carry on and come back round the block.",
                "basics", 20);
        }
    }

    /// <summary>Road craft: position, lanes, stopping places, speed for the conditions, room for others.</summary>
    private void JudgeRoad(double dt, double speed)
    {
        double kmh = MathUtil.Kmh(speed);
        if (Nav.Edge >= 0 && speed > 0.5 && kmh > CurrentLimit) Stats.OverLimitTime += dt;
        var h = Player.Heading;

        // ---- the approach to the next junction
        if (Nav.InNode < 0 && Nav.Edge >= 0)
        {
            var e = City.Edges[Nav.Edge];
            var node = City.Nodes[Nav.Toward];
            if (_jNode != node.Id) { _jNode = node.Id; _kmhAt10 = -1; _stopFront = 999; _minSpeedNearLine = 99; }
            double front = Nav.DistToBox - Player.Length / 2;
            if (front <= 10 && _kmhAt10 < 0 && front > 0) _kmhAt10 = kmh;
            if (speed < 0.3 && front < 25) _stopFront = front;
            if (front < 5) _minSpeedNearLine = Math.Min(_minSpeedNearLine, speed);
            bool multi = e.Zone == Zone.Motorway || e.Lanes >= 2;
            double boundary = e.LaneOff - City.LaneWidth / 2;
            if (front < 25) { _entryMulti = multi && !e.BusLane; _entryLaneLeft = multi && Nav.LatOwn < boundary; }

            // Stopped over the line at a red light or a STOP.
            var ctrl = City.ControlFor(node, Nav.TravelDir);
            bool mustHold = ctrl == ApproachControl.Stop
                            || (ctrl == ApproachControl.Light && City.LightFor(node, Nav.TravelDir, Time) != LightColor.Green);
            if (speed < 0.2 && mustHold && front < -0.6 && !node.Roundabout)
                Fault("stop-line", Severity.Minor, "Stopped beyond the stop line",
                    "Stop with the front of the car at the line, not past it: you block the crossing pedestrians and the traffic turning in.", "signs", 20);
        }

        // ---- stopped on a pedestrian crossing
        if (speed < 0.2 && Nav.InNode < 0 && Nav.Edge >= 0 && City.Edges[Nav.Edge] is { HasCrosswalk: true } ce)
        {
            double cw = Nav.From == ce.A ? ce.CrosswalkS : ce.Length - ce.CrosswalkS;
            bool on = Nav.S + Player.Length / 2 > cw - City.CrosswalkHalf && Nav.S - Player.Length / 2 < cw + City.CrosswalkHalf;
            _crossStopTime = on ? _crossStopTime + dt : 0;
            if (_crossStopTime > 2)
            {
                _crossStopTime = -999;
                Fault("crosswalk-stop", Severity.Minor, "Stopped on a pedestrian crossing",
                    "Never stop on a zebra crossing, even in a queue: wait before it until there is room for your whole car beyond it.", "vulnerable", 30);
            }
        }
        else if (speed >= 0.2) _crossStopTime = 0;

        // ---- stopped in the middle of a junction, blocking it (entered without room to leave)
        if (speed < 0.2 && Nav.InNode >= 0 && !City.Nodes[Nav.InNode].Roundabout && VehicleAheadOfPlayer(7))
        {
            _boxStopTime += dt;
            if (_boxStopTime > 4)
            {
                _boxStopTime = -999;
                Fault("box-block", Severity.Serious, "Stopped in the junction, blocking it",
                    "Only enter a junction if you can leave it: when the traffic beyond is queuing, wait before the junction, even on green.", "priorities", 30);
            }
        }
        else if (speed >= 0.2 || Nav.InNode < 0) _boxStopTime = 0;

        // ---- queuing: leave a gap to the car in front
        if (speed < 0.2)
        {
            double gap = GapAhead(out var lead);
            if (lead != null && lead.Speed < 0.3 && gap < 1.2)
            {
                _queueTime += dt;
                if (_queueTime > 2)
                {
                    _queueTime = -999;
                    Fault("queue-gap", Severity.Minor, $"Stopped too close behind the car in front ({Math.Max(0, gap):0.0} m)",
                        "When you stop in a queue you should still see the rear tyres of the car in front on the road (2–3 m): room to go round it if it breaks down.", "speed", 40);
                }
            }
            else if (_queueTime > 0) _queueTime = 0;
        }
        else if (_queueTime < 0 && speed > 2) _queueTime = 0;

        // ---- time gap at speed (two seconds on open roads)
        if (speed > 8 && Nav.InNode < 0)
        {
            double gap = GapAhead(out var lead);
            if (lead != null && gap > 0)
            {
                double t = gap / speed;
                Stats.MinTimeGap = Math.Min(Stats.MinTimeGap, t);
                if (kmh > (WetOrMisty ? 50 : 70) && t < (WetOrMisty ? 2.5 : 1.5)) _gapTime += dt; else _gapTime = Math.Max(0, _gapTime - dt);
                if (_gapTime > 5)
                {
                    _gapTime = 0;
                    Fault("tailgating", Severity.Minor, WetOrMisty ? $"Gap too short for the conditions at {kmh:0} km/h ({t:0.0} s)" : $"Gap under two seconds at {kmh:0} km/h ({t:0.0} s)",
                        WetOrMisty ? "On a wet road or in poor visibility you need far longer to stop: keep at least three seconds behind the vehicle in front (art. 10; the figure is the examiners' rule of thumb)." : "Keep a distance that lets you stop if the vehicle in front brakes suddenly (art. 10). The examiners' rule of thumb is two seconds: count « one thousand and one, one thousand and two » from a fixed point.", "speed", 15);
                }
            }
        }

        if (Nav.InNode >= 0 || Nav.Edge < 0) { _latEdge = -1; return; }
        var edge = City.Edges[Nav.Edge];
        bool multiLane = edge.Zone == Zone.Motorway || edge.Lanes >= 2;
        bool twoWay = edge.OneWay == 0 && !multiLane;
        bool inNarrow = edge.HasNarrow;
        bool obstacle = Vehicles.Any(v =>
        {
            if (!IsObstacle(v) && v.Speed > 2) return false;
            var rel = v.Pos - Player.Pos; double f = Vec2.Dot(rel, h);
            return f > -8 && f < 35 && Math.Abs(Vec2.Dot(rel, h.Right)) < 4;
        });

        // ---- lane keeping: how steadily the car holds its line
        if (_latEdge != edge.Id) { _latEdge = edge.Id; _latMean = Nav.LatOwn; _latVar = 0; }
        double a = Math.Min(1, dt / 4);
        double dev = Nav.LatOwn - _latMean;
        _latMean += dev * a;
        _latVar += (dev * dev - _latVar) * a;
        bool steadyStretch = speed > 8 && Time - _lastLaneChangeAt > 6 && Time - _exitTime > 4 && !obstacle && !inNarrow && _pullOutAt < 0;
        if (steadyStretch && twoWay)
        {
            double off = Nav.LatOwn - edge.LaneOffsetFor;
            Stats.LatSqSum += off * off * dt; Stats.LatSamples += dt;
        }
        if (steadyStretch && Math.Sqrt(Math.Max(0, _latVar)) > 0.45)
        {
            _latVar = 0;
            Fault("weaving", Severity.Minor, "Unsteady steering: the car wandered in its lane",
                "Look far ahead, where you want to go, and make small, early steering corrections: the car follows your eyes.", "basics", 40);
        }

        // ---- too close to the centre line on a two-way road
        if (twoWay && steadyStretch && Nav.LatOwn > 0.35 && Nav.LatOwn < edge.LaneOffsetFor - 1.1)
        {
            _centreTime += dt;
            if (_centreTime > 6)
            {
                _centreTime = 0;
                Fault("centre", Severity.Minor, "Driving too close to the centre line",
                    "Keep to the middle of your lane, towards the right: oncoming drivers, and cars cutting the corner, need the room.", "sharing", 30);
            }
        }
        else _centreTime = Math.Max(0, _centreTime - dt);

        // ---- straddling two lanes
        if (multiLane && speed > 5)
        {
            double boundary = edge.LaneOff - City.LaneWidth / 2;
            if (Math.Abs(Nav.LatOwn - boundary) < 0.55) _straddleTime += dt; else _straddleTime = 0;
            if (_straddleTime > 4)
            {
                _straddleTime = 0;
                Fault("straddle", Severity.Minor, "Straddled two lanes",
                    "Drive in the middle of one lane. Change lanes deliberately (mirror, signal, blind spot, move), not by drifting.", "sharing", 30);
            }
        }

        // ---- after a turn: ended up on the wrong side (cut the corner, or swung wide)
        if (_exitTwoWay && Time - _exitTime < 3 && Nav.LatOwn < -0.4 && speed > 2 && !obstacle)
        {
            _cutTime += dt;
            if (_cutTime > 0.7)
            {
                _cutTime = -999;
                Fault("cut-corner", Severity.Minor, "Finished the turn on the wrong side of the road",
                    "Turning left, go round the centre of the junction; turning right, keep close to the kerb. Either way, come out in your own lane.", "sharing", 15);
            }
        }
        else if (Time - _exitTime >= 3) _cutTime = 0;

        // ---- a pedestrian waiting at a zebra crossing ahead: slow down, be ready to let them cross
        if (edge.HasCrosswalk && kmh > 30)
        {
            double cw = Nav.From == edge.A ? edge.CrosswalkS : edge.Length - edge.CrosswalkS;
            double ahead = cw - Nav.S - Player.Length / 2;
            if (ahead > 2 && ahead < 18)
            {
                var cwPos = City.Nodes[edge.A].Pos + edge.Dir * edge.CrosswalkS;
                if (Pedestrians.Any(q => !q.Animal && q.State == PedState.Waiting && Vec2.Dist(q.Pos, cwPos) < edge.HalfWidthGuess() + 4))
                    Fault("zebra-approach", Severity.Minor, $"Did not slow for the pedestrian waiting at the crossing ({kmh:0} km/h)",
                        "Someone waiting at a zebra crossing may step out: lift off, cover the brake and be ready to stop and let them cross.", "vulnerable", 20);
            }
        }

        // ---- too slow on an open road, holding everybody up
        if (edge.Zone is Zone.Rural or Zone.Motorway && speed > 1 && !PoliceOrder && kmh < (edge.Zone == Zone.Motorway && !edge.Slip ? 60 : CurrentLimit * 0.5) && (Nav.DistToBox > 60 || edge.Zone == Zone.Motorway && City.Nodes[Nav.Toward].Degree <= 2) && !inNarrow && !obstacle
            && !Vehicles.Any(v => v.Siren && Vec2.Dist(v.Pos, Player.Pos) < 80)
            && !Pedestrians.Any(q => q.Animal && Vec2.Dist(q.Pos, Player.Pos) < 90)
            && GapAhead(out _) > 70)
        {
            _slowTime += dt;
            if (_slowTime > 15)
            {
                _slowTime = -30;
                Fault("too-slow", Severity.Minor, $"Driving too slowly for the road ({kmh:0} km/h, limit {CurrentLimit})",
                    edge.Zone == Zone.Motorway
                        ? "On the motorway the minimum speed is 60 km/h in normal traffic (Art. 18). Keep up with the flow when it is safe."
                        : "Do not hold up the traffic by driving abnormally slowly without a reason (Art. 23): it tempts others into risky overtaking.",
                    "speed", 60);
            }
        }
        else if (_slowTime > 0) _slowTime = Math.Max(0, _slowTime - dt);

        // ---- indicator left on
        if (Player.Signal != 0 && !_signalLeftOnFlagged && !_parkPhase && speed > 4 && Time - _signalOnAt > 12
            && DistanceDriven - _signalOnDist > 120 && Nav.DistToBox > 35 && _pullOutAt < 0 && Time - _lastLaneChangeAt > 8)
        {
            _signalLeftOnFlagged = true;
            Fault("signal-left-on", Severity.Minor, "Indicator left on",
                "Your indicator kept flashing after the manoeuvre. It misleads others: cancel it (Q / E) as soon as you have turned or changed lane.", "sharing", 10);
        }
    }

    /// <summary>Distance between bumpers to the nearest vehicle ahead in the car's path, and that vehicle.</summary>
    private double GapAhead(out Vehicle? lead)
    {
        lead = null;
        var h = Player.Heading;
        double best = double.MaxValue;
        foreach (var v in Vehicles)
        {
            if (Vec2.Dot(v.Heading, h) < 0.7) continue;
            var rel = v.Pos - Player.Pos;
            double f = Vec2.Dot(rel, h);
            if (f <= 0 || Math.Abs(Vec2.Dot(rel, h.Right)) > 1.6) continue;
            double gap = f - v.Length / 2 - Player.Length / 2;
            if (gap < best) { best = gap; lead = v; }
        }
        return best;
    }

    /// <summary>Is there something ahead that justifies braking hard (a hazard the learner had to react to)?</summary>
    private bool HazardAhead(double range)
    {
        var h = Player.Heading;
        foreach (var v in Vehicles)
        {
            var rel = v.Pos - Player.Pos;
            double f = Vec2.Dot(rel, h), l = Vec2.Dot(rel, h.Right);
            if (f < 0 || f > range || Math.Abs(l) > 4) continue;
            if (v.Braking || v.Erratic != ErraticMode.None || v.Speed < Math.Abs(Player.Speed) - 2 || Vec2.Dot(v.Heading, h) < 0.7 || v.Siren) return true;
        }
        foreach (var p in Pedestrians)
        {
            if (p.State == PedState.Done || p.State == PedState.Walking) continue;
            var rel = p.Pos - Player.Pos;
            double f = Vec2.Dot(rel, h);
            if (f > 0 && f < range && Math.Abs(Vec2.Dot(rel, h.Right)) < 8) return true;
        }
        if (Nav.InNode < 0 && Nav.Toward >= 0 && Nav.DistToBox < 45)
        {
            var node = City.Nodes[Nav.Toward];
            if (City.ControlFor(node, Nav.TravelDir) == ApproachControl.Light && City.LightFor(node, Nav.TravelDir, Time) != LightColor.Green) return true;
            if (City.ControlFor(node, Nav.TravelDir) is ApproachControl.Stop or ApproachControl.Yield or ApproachControl.PriorityRight) return true;
            if (node.Roundabout) return true;
        }
        return false;
    }

    /// <summary>The horn (Art. 43, 44): in town only for an immediate danger; out of town also to warn
    /// (before overtaking, at a blind bend); at night, lights instead of the horn except in extreme danger.</summary>
    private void JudgeHorn()
    {
        if (Nav.Edge < 0 || HornAtCart() || HornDanger()) return;
        bool night = Darkness > 0.5;
        if (CurrentZone == Zone.City)
        {
            Fault("horn-town", Severity.Minor, "Used the horn without a danger",
                night ? "In town, and especially at night, the horn is for an immediate danger only. Impatience is not a danger."
                      : "In a built-up area the horn is only to warn of an immediate danger — not to hurry someone or to greet.", "sharing", 30);
            return;
        }
        // Out of town a warning is allowed when it is useful: someone ahead to overtake, or a blind bend.
        var h = Player.Heading;
        bool useful = Vehicles.Any(v =>
        {
            var rel = v.Pos - Player.Pos; double f = Vec2.Dot(rel, h);
            return f > 0 && f < 60 && Math.Abs(Vec2.Dot(rel, h.Right)) < 4 && Vec2.Dot(v.Heading, h) > 0.7;
        }) || Pedestrians.Any(p => Vec2.Dist(p.Pos, Player.Pos) < 50) || CurrentZone == Zone.Mountain;
        if (night)
            Fault("horn-town", Severity.Minor, "Used the horn at night",
                "At night, warn with a flash of the headlights instead of the horn — the horn is for extreme danger only.", "sharing", 30);
        else if (!useful)
            Fault("horn-town", Severity.Minor, "Used the horn for no reason",
                "Out of town the horn may warn others when it is really needed (before overtaking, at a blind bend) — not otherwise.", "sharing", 30);
    }

    // ------------------------------------------------------------------ hooks used by the rule checks

    /// <summary>A lane change on a multi-lane road (from CheckLanes): blind spot on that side.</summary>
    private void JudgeLaneChange(bool toLeft)
    {
        _lastLaneChangeAt = Time;
        Stats.LaneChanges++;
        JudgeMirrorsBeforeMove(toLeft, "Changed lanes");
        JudgeLateLaneChange();
        if (!Observing) return;
        if (toLeft ? LookedLeft(5) : LookedRight(5)) { Stats.LaneChangesChecked++; return; }
        Fault("blind-spot", Severity.Minor, $"Changed lanes without checking the {(toLeft ? "left" : "right")} blind spot",
            "Mirror, signal, then a quick look over your shoulder into the blind spot (J / L, or the mouse) before moving across.", "sharing", 10);
    }

    /// <summary>Pulling out to pass (from CheckOvertaking).</summary>
    private void JudgePullOut(Edge e)
    {
        _lastLaneChangeAt = Time;
        JudgeMirrorsBeforeMove(true, "Pulled out");
        double cwAhead = double.MaxValue;
        if (e.HasCrosswalk)
        {
            double cw = Nav.From == e.A ? e.CrosswalkS : e.Length - e.CrosswalkS;
            cwAhead = Math.Abs(cw - Nav.S);
        }
        _pullOutNearCrossing = cwAhead < 25;
        if (Observing && !LookedLeft(5) && Vehicles.Any(v => !IsObstacle(v) && Vec2.Dist(v.Pos, Player.Pos) < 40))
            Fault("blind-spot", Severity.Minor, "Pulled out without checking the blind spot",
                "Before pulling out: interior mirror, left mirror, signal left, then a glance over your left shoulder.", "sharing", 10);
    }

    /// <summary>
    /// While alongside a vehicle being passed (from CheckOvertaking): the smallest side gap. At the end of the pass:
    /// room left to two-wheelers and carts, and no overtaking at junctions or crossings.
    /// </summary>
    private void JudgeAlongside(Vehicle v, double lateral)
    {
        double gap = Math.Abs(lateral) - (v.Width + Player.Width) / 2;
        _alongsideGap[v.Id] = _alongsideGap.TryGetValue(v.Id, out var g) ? Math.Min(g, gap) : gap;
    }

    /// <returns>True when the overtake broke a rule (the caller then does not praise it).</returns>
    private bool JudgePassed(Vehicle v, bool twoWay)
    {
        Stats.Overtakes++;
        bool bad = false;
        if (_alongsideGap.Remove(v.Id, out var gap))
        {
            bool vulnerable = v.Kind is VehicleKind.Scooter or VehicleKind.Cart or VehicleKind.Motorcycle or VehicleKind.Bicycle;
            if (vulnerable && gap < 1.0)
                bad |= Fault("close-pass", Severity.Serious, $"Passed the {(v.Kind switch { VehicleKind.Scooter => "scooter", VehicleKind.Motorcycle => "motorcycle", _ => "cart" })} too close ({Math.Max(0, gap):0.0} m)",
                    "Never pass a two-wheeler, an animal-drawn cart, a rider or a pedestrian with less than 1 m to the side. A wobble or a gust is enough to bring them down.",
                    "vulnerable", 10);
            else if (gap < 0.45)
                bad |= Fault("close-pass", Severity.Minor, $"Passed too close ({Math.Max(0, gap):0.0} m to the side)",
                    "Leave a safe gap when passing: the other vehicle may drift, a door may open.", "sharing", 10);
        }
        if (_pullOutNearCrossing && v.Speed > 1)
            bad |= Fault("overtake-crossing", Severity.Serious, "Overtook at a pedestrian crossing",
                "Overtaking a moving vehicle when approaching a pedestrian crossing is forbidden: it hides someone who may be stepping out.",
                "sharing", 10);
        return bad;
    }
}

internal static class EdgeExtensions
{
    /// <summary>Half the carriageway width plus the pavement, roughly (for "near the crossing" tests).</summary>
    public static double HalfWidthGuess(this Edge e) => e.LaneOff + City.LaneWidth / 2;
}
