namespace ElDriving.Sim;

/// <summary>A manoeuvre the examiner asks for during the drive.</summary>
public enum ExamTask { None, EmergencyStop, TurnRound, Reverse }

/// <summary>
/// What the examiner asks for, beyond following the route: an emergency stop on command, turning the car round in the road,
/// reversing along the kerb; a stretch of independent driving without spoken directions. And what the examiner notes along
/// the way: hill starts, turns off the planned route (not a fault), lane changes at the last moment.
/// Tasks are given on ordinary drives only (not in drills or guided situations), on a quiet two-way street in town.
/// </summary>
public sealed partial class Simulation
{
    /// <summary>The examiner may ask for manoeuvres and independent driving (ordinary drives only).</summary>
    public bool TasksOn => Config.ExaminerTasks && Drill is null && Situation is null;

    /// <summary>The task under way, and what the examiner says (shown large on the HUD).</summary>
    public ExamTask Task { get; private set; }
    public string? TaskPrompt { get; private set; }
    /// <summary>No spoken directions for now: the learner follows the route on the map.</summary>
    public bool Independent { get; private set; }

    private HashSet<string>? _taskExempt;
    private int _taskPhase;
    private double _taskAt, _nextTaskAt = double.NaN, _phaseAt;
    private Random? _taskRng;
    private readonly List<ExamTask> _taskQueue = new();
    private bool _taskFaulted;

    // emergency stop
    private Vec2 _esPos; private double _esV0, _esHeading, _esReactAt, _esBrakePos, _esMaxSlip;
    // turning round and reversing
    private double _trHeading; private int _trMoves, _trDir; private bool _trLooked, _trKerb;
    private Vec2 _rvPos; private double _rvLat, _rvDev, _rvMaxKmh, _rvTime, _rvLookTime, _rvDist;
    // independent driving
    private double _indepAt = double.NaN, _indepFrom;
    // hill starts, first move-off, route
    private double _stillFor; private bool _hsArmed, _hsStall, _hsPraised, _firstMoveJudged;
    private double _hsRoll;
    private int _planEdge = -1, _planNode = -1, _planNext = -1;

    private static readonly HashSet<string> EmergencyExempt = new()
        { "harsh-brake", "passengers", "stop-lane", "skid", "queue-gap", "tailgating", "too-slow", "hesitation", "mirrors" };
    private static readonly HashSet<string> TurnExempt = new()
        { "wrong-side", "park-left", "stop-lane", "reverse-road", "rejoin-signal", "centre", "straddle", "cut-corner", "weaving", "sidewalk",
          "too-slow", "blind-spot", "moving-off", "signal-left-on", "line", "rollback", "mirrors", "park-junction" };
    private static readonly HashSet<string> ReverseExempt = new()
        { "reverse-road", "rollback", "rejoin-signal", "stop-lane", "too-slow", "park-left", "moving-off", "sidewalk", "mirrors", "park-junction" };
    private static readonly HashSet<string> PullUpExempt = new() { "stop-lane", "rejoin-signal" };

    /// <summary>Everything the examiner judges beyond the rule checks (every tick, after them).</summary>
    private void JudgeExam(double dt)
    {
        double speed = Math.Abs(Player.Speed);
        JudgeMirrors(speed);
        JudgeReactions(speed);
        JudgeSight(dt, speed);
        JudgeHillStart(dt, speed);
        if (!_firstMoveJudged && speed > 1) { _firstMoveJudged = true; JudgeMirrorsMovingOff(); }
        if (Situation != null) return;
        TrackRoute();
        if (TasksOn && !Finished) { RunTasks(dt, speed); RunIndependent(); }
        RecordReplay();
    }

    // ------------------------------------------------------------------ hill starts

    private void JudgeHillStart(double dt, double speed)
    {
        var p = Player;
        if (speed < 0.2)
        {
            _stillFor += dt;
            if (!_hsArmed && _stillFor > 1.5 && PlayerGrade > 0.05 && p.Gear >= 0 && !p.Profile.TwoWheeler && Nav.Edge >= 0)
            { _hsArmed = true; _hsRoll = 0; _hsStall = false; }
        }
        else _stillFor = 0;
        if (!_hsArmed) return;
        if (p.U < 0) _hsRoll += -p.U * dt;
        if (p.Stalled) _hsStall = true;
        if (p.U > 2)
        {
            _hsArmed = false;
            Exam.HillStarts++;
            if (_hsRoll < 0.3 && !_hsStall)
            {
                Exam.CleanHillStarts++;
                if (!_hsPraised)
                {
                    _hsPraised = true;
                    Pass("hill-start", "Clean hill start",
                        $"You moved off up a {PlayerGrade * 100:0}% slope without rolling back or stalling: brake held until the engine pulled.", "basics");
                }
            }
        }
    }

    // ------------------------------------------------------------------ the route

    /// <summary>A turn off the planned route: noted, never marked (an examiner does not mark a wrong turn taken safely).</summary>
    private void TrackRoute()
    {
        if (OnCircuit || Nav.Edge < 0 || Nav.InNode >= 0) return;
        if (_planEdge >= 0 && Nav.Edge != _planEdge && Nav.From == _planNode && _planNext >= 0 && Nav.Toward != _planNext)
        {
            Exam.WrongTurns++;
            AddEvent(new DriveEvent(Time, Severity.Info, "wrong-turn", "Left the planned route",
                "Not a fault: an examiner does not mark a wrong turn taken safely. The route has been worked out again from here.", "basics"));
        }
        _planEdge = Nav.Edge;
        _planNode = Nav.Toward;
        _planNext = Route.Count >= 2 && Route[0] == Nav.Toward ? Route[1]
            : Route.Count == 1 && Route[0] == Nav.Toward ? DestExitNode(Route[0]) : -1;
    }

    /// <summary>From the lane checks: a lane change in the last metres before a junction.</summary>
    private void JudgeLateLaneChange()
    {
        if (Nav.Edge < 0 || Nav.InNode >= 0 || Player.U < 3 || Nav.DistToBox > 15 || _parkPhase) return;
        // Going round something stopped in the lane is not a late choice of lane.
        var h = Player.Heading;
        if (Vehicles.Any(v => v.Speed < 2 && Vec2.Dot(v.Pos - Player.Pos, h) is > -6 and < 30 && Math.Abs(Vec2.Dot(v.Pos - Player.Pos, h.Right)) < 5)) return;
        Fault("late-lane", Severity.Minor, "Changed lanes at the last moment before the junction",
            "Pick your lane early, about 50 m before the junction, after mirror and signal. If you are in the wrong lane at the last moment, carry on and come back round.",
            "sharing", 10);
    }

    // ------------------------------------------------------------------ independent driving

    private void RunIndependent()
    {
        if (double.IsNaN(_indepAt)) _indepAt = 200 + TaskRng.NextDouble() * 160;
        if (!Independent && _indepAt > 0 && Time > _indepAt && Waypoints.Count > 0 && Task == ExamTask.None)
        {
            Independent = true;
            _indepFrom = DistanceDriven;
            AddEvent(new DriveEvent(Time, Severity.Info, "independent", "Independent driving",
                $"For the next part there are no spoken directions: follow the route to {LegName} on the map (M) and choose your lanes and signals yourself. A wrong turn is not a fault.", "basics"));
        }
        if (!Independent) return;
        Exam.IndependentDistance = DistanceDriven - _indepFrom;
        if (Exam.IndependentDistance > 1200 || Waypoints.Count == 0 || ParkTask != ParkKind.None && _parkPhase)
        {
            Independent = false;
            _indepAt = -1;
            AddEvent(new DriveEvent(Time, Severity.Info, "independent", "Directions again",
                $"Independent driving over: {Exam.IndependentDistance:0} m with {Exam.WrongTurns} turn{(Exam.WrongTurns == 1 ? "" : "s")} off the route. The directions are back.", "basics"));
        }
    }

    // ------------------------------------------------------------------ the tasks

    /// <summary>For the tests: the tasks to give, in this order, from this time on.</summary>
    internal void PlanTasks(double from, params ExamTask[] order)
    {
        _nextTaskAt = from;
        _taskQueue.Clear();
        _taskQueue.AddRange(order);
        _indepAt = -1;
    }

    private Random TaskRng => _taskRng ??= new Random(Config.Seed * 31 + 7);

    /// <summary>A quiet two-way street in town, with room ahead and behind and nobody about: somewhere a task can be asked for.</summary>
    internal bool QuietStreetProbe(bool nothingBehind) => QuietStreet(nothingBehind);

    private bool QuietStreet(bool nothingBehind)
    {
        if (Nav.Edge < 0 || Nav.InNode >= 0 || _parkPhase || Player.Disabled || PoliceOrder) return false;
        var e = City.Edges[Nav.Edge];
        if (e.Zone != Zone.City || e.OneWay != 0 || e.Lanes >= 2 || e.NoOvertake || e.HasNarrow || e.School || e.Slip || e.BusLane || e.Structure != Structure.None) return false;
        // Town blocks are about 72 m long: room to stop from 50 km/h before the junction, or to pull up and turn.
        if (Nav.DistToBox < (nothingBehind ? 32 : 24) || Nav.S < 12) return false;
        if (e.HasCrosswalk && Math.Abs((Nav.From == e.A ? e.CrosswalkS : e.Length - e.CrosswalkS) - Nav.S) < 20) return false;
        var h = Player.Heading;
        foreach (var v in Vehicles)
        {
            if (v.Done || v.Kind == VehicleKind.Parked) continue;
            var rel = v.Pos - Player.Pos;
            double f = Vec2.Dot(rel, h);
            if (Math.Abs(Vec2.Dot(rel, h.Right)) > 12) continue;
            if (f > -(nothingBehind ? 30 : 15) && f < 40) return false;
        }
        return !Pedestrians.Any(q => q.State == PedState.Crossing && Vec2.Dist(q.Pos, Player.Pos) < 50);
    }

    private void Say(string prompt, bool log = true)
    {
        TaskPrompt = prompt;
        _phaseAt = Time;
        if (log) AddEvent(new DriveEvent(Time, Severity.Info, "task", $"Examiner: {prompt}", "", "basics"));
    }

    private void RunTasks(double dt, double speed)
    {
        if (double.IsNaN(_nextTaskAt))
        {
            _nextTaskAt = 60 + TaskRng.NextDouble() * 50;
            _taskQueue.AddRange(new[] { ExamTask.EmergencyStop, ExamTask.TurnRound, ExamTask.Reverse }.OrderBy(_ => TaskRng.Next()));
        }
        if (Task == ExamTask.None)
        {
            if (_taskQueue.Count == 0 || Time < _nextTaskAt || Independent) return;
            var next = _taskQueue[0];
            bool ok = next == ExamTask.EmergencyStop ? speed is > 5.5 and < 16 && QuietStreet(nothingBehind: true) : QuietStreet(nothingBehind: false);
            if (!ok) return;
            _taskQueue.RemoveAt(0);
            Task = next; _taskPhase = 0; _taskAt = Time; _taskFaulted = false;
            Exam.TasksGiven++;
            switch (next)
            {
                case ExamTask.EmergencyStop:
                    Say("In a moment I will ask you to stop as if a child had run out. When I say STOP, stop as quickly and safely as you can.");
                    _taskExempt = null;
                    break;
                default:
                    Say("Pull up on the right at a safe place, please.");
                    _taskExempt = PullUpExempt;
                    break;
            }
            return;
        }
        switch (Task)
        {
            case ExamTask.EmergencyStop: RunEmergencyStop(speed); break;
            case ExamTask.TurnRound: RunPullUp(speed, () => StartTurnRound(), () => RunTurnRound(dt)); break;
            case ExamTask.Reverse: RunPullUp(speed, () => StartReverse(), () => RunReverse(dt)); break;
        }
    }

    private void EndTask(bool done)
    {
        if (done) Exam.TasksDone++;
        Task = ExamTask.None;
        TaskPrompt = null;
        _taskExempt = null;
        _nextTaskAt = Time + 110 + TaskRng.NextDouble() * 90;
    }

    private void TaskFault(string code, Severity sev, string title, string detail)
    {
        _taskFaulted = true;
        Fault(code, sev, title, detail, "basics", 2);
    }

    /// <summary>The emergency stop is under way: the learner's hard braking is what was asked for.</summary>
    private bool EmergencyStopActive => Task == ExamTask.EmergencyStop && _taskPhase >= 1;

    private void RunEmergencyStop(double speed)
    {
        var p = Player;
        switch (_taskPhase)
        {
            case 0:   // the warning; STOP comes a few seconds later, when it is still safe
                if (Time - _phaseAt < 4 + (_taskAt * 7919 % 3)) return;
                if (speed < 5 || !QuietStreet(nothingBehind: true))
                {
                    if (Time - _phaseAt > 30) { Say("Never mind the emergency stop for now. Carry on.", log: false); EndTask(false); }
                    return;
                }
                _taskPhase = 1;
                _taskExempt = EmergencyExempt;
                _esPos = p.Pos; _esV0 = speed; _esHeading = p.Angle; _esReactAt = -1; _esMaxSlip = 0;
                Say("STOP!");
                return;
            case 1:   // stopping
                if (_esReactAt < 0 && p.Throttle < 0.08 && p.BrakePedal > 0.3) { _esReactAt = Time; _esBrakePos = DistanceDriven; }
                _esMaxSlip = Math.Max(_esMaxSlip, p.Slip);
                if (speed < 0.2)
                {
                    double rt = _esReactAt < 0 ? Time - _phaseAt : _esReactAt - _phaseAt;
                    double dist = Vec2.Dist(_esPos, p.Pos);
                    double braking = _esReactAt < 0 ? dist : Math.Max(0.5, DistanceDriven - _esBrakePos);
                    double decel = _esV0 * _esV0 / (2 * braking);
                    double heading = Math.Abs(MathUtil.WrapAngle(p.Angle - _esHeading));
                    Exam.EmergencyReaction = rt; Exam.EmergencyDistance = dist;
                    double kmh = MathUtil.Kmh(_esV0);
                    if (rt > 1.5)
                        TaskFault("task-emergency", Severity.Minor, $"Slow to react to the emergency stop ({rt:0.0} s)",
                            "When the examiner says STOP, your foot goes from the accelerator to the brake at once: every tenth of a second is a metre and more.");
                    if (decel < 4.5 * GripAt(_esV0))
                        TaskFault("task-emergency", Severity.Minor, $"Did not brake firmly enough ({decel:0.0} m/s²)",
                            "In an emergency stop, brake hard and progressively at once (on a car with ABS, press as hard as you can and keep pressing).");
                    if (heading > 0.2)
                        TaskFault("task-emergency", Severity.Minor, "Lost the straight line while stopping",
                            "Keep both hands on the wheel and the car straight while braking hard: steering and braking together is how a car spins.");
                    if (_esMaxSlip > 0.7 && !p.Profile.Abs)
                        TaskFault("task-emergency", Severity.Serious, "Locked the wheels in the emergency stop",
                            "Without ABS, wheels that lock no longer steer and the car slides further: brake hard, and ease off a little if the wheels lock, then brake again.");
                    if (!_taskFaulted)
                        Pass("task-emergency", "Emergency stop well done",
                            $"You reacted in {rt:0.0} s and stopped in {dist:0} m from {kmh:0} km/h, in a straight line.", "basics");
                    _taskPhase = 2;
                    Say("Thank you. Move off again when you are ready.");
                }
                else if (Time - _phaseAt > 12)
                {
                    TaskFault("task-emergency", Severity.Serious, "Did not stop when told to",
                        "When the examiner says STOP, you stop at once, as if a child had run out in front of you.");
                    EndTask(false);
                }
                return;
            default:  // moving off again: mirrors and the blind spot
                if (speed > 1)
                {
                    JudgeMovingOffAgain();
                    EndTask(!_taskFaulted);
                }
                return;
        }
    }

    private void JudgeMovingOffAgain()
    {
        _taskExempt = null;
        JudgeMirrorsMovingOff();
        if (Observing && !LookedLeft(6))
            Fault("moving-off", Severity.Minor, "Moved off without checking the blind spot",
                "Before moving off: mirrors, then a look over your LEFT shoulder (J, or the mouse) for a car or scooter coming up beside you.", "safety", 10);
    }

    /// <summary>Phase 0 of the manoeuvres: pull up at the kerb, then the manoeuvre itself.</summary>
    private void RunPullUp(double speed, Action start, Action run)
    {
        if (_taskPhase >= 1) { run(); return; }
        if (speed < 0.2 && Nav.Edge >= 0 && Nav.InNode < 0)
        {
            var e = City.Edges[Nav.Edge];
            bool atKerb = e.Half - (Math.Abs(Nav.LatOwn) + Player.Width / 2) < 0.9 && Nav.LatOwn > 0;
            if (atKerb && Time - _phaseAt > 1.5 && _stillFor > 1.5) { _taskPhase = 1; start(); return; }
        }
        if (Time - _phaseAt > 45)
        {
            Say("Never mind, carry on along the route.", log: false);
            EndTask(false);
        }
    }

    private void StartTurnRound()
    {
        _taskExempt = TurnExempt;
        _trHeading = Player.Angle; _trMoves = 0; _trDir = 0; _trLooked = true; _trKerb = false;
        Say("Now turn the car round to face the other way, using forward and reverse gears. Take your time.");
    }

    private void RunTurnRound(double dt)
    {
        var p = Player;
        if (_taskPhase == 2)
        {
            // Facing the other way: the manoeuvre ends once the car is on its way in its own lane.
            if (Math.Abs(p.U) > 1.5)
            {
                if (_trMoves > 5)
                    TaskFault("task-turn", Severity.Minor, $"Took {_trMoves} moves to turn round",
                        "Aim for three moves (forward, reverse, forward), five at most: use full lock early, and move slowly with the wheel turning quickly.");
                if (!_taskFaulted)
                    Pass("task-turn", "Turned the car round", $"Round in {_trMoves} moves, without touching the kerb, looking all round before each move.", "basics");
                JudgeMovingOffAgain();
                EndTask(!_taskFaulted);
            }
            return;
        }
        int dir = p.U > 0.3 ? 1 : p.U < -0.3 ? -1 : 0;
        if (dir != 0 && dir != _trDir)
        {
            _trMoves++;
            if (Observing && !(LookedLeft(6) && LookedRight(6)) && _trLooked)
            {
                _trLooked = false;
                TaskFault("task-turn", Severity.Minor, "Did not look all round before a move",
                    "Before each move of the turn, look both ways along the road (and behind before reversing): you are across the traffic.");
            }
            _trDir = dir;
        }
        if (Nav.Surface == Surface.Sidewalk && !_trKerb)
        {
            _trKerb = true;
            TaskFault("task-turn", Severity.Minor, "Mounted the kerb while turning round",
                "Stop before the kerb: a wheel up on it can hurt someone on the pavement and damage the tyre. Reverse sooner.");
        }
        if (Vec2.Dot(p.Heading, Vec2.FromAngle(_trHeading)) < -0.85 && Nav.LatOwn > 0) _taskPhase = 2;
        else if (Time - _phaseAt > 150)
        {
            TaskFault("task-turn", Severity.Minor, "Could not turn the car round",
                "Turning in the road: forward to the far side on full lock, reverse on the opposite lock, then forward again, slowly.");
            EndTask(false);
        }
    }

    private void StartReverse()
    {
        _taskExempt = ReverseExempt;
        _rvPos = Player.Pos; _rvLat = Nav.LatOwn; _rvDev = 0; _rvMaxKmh = 0; _rvTime = 0; _rvLookTime = 0; _rvDist = 0; _trKerb = false;
        Say("Now reverse in a straight line for about 10 metres, keeping close to the kerb.");
    }

    private void RunReverse(double dt)
    {
        var p = Player;
        if (_taskPhase == 2)
        {
            if (Math.Abs(p.U) > 1) { JudgeMovingOffAgain(); EndTask(!_taskFaulted); }
            return;
        }
        if (p.U < -0.3)
        {
            _rvTime += dt;
            if (LookedLeft(1) || LookedRight(1) || Time - _mirrorInAt < 1) _rvLookTime += dt;
            _rvMaxKmh = Math.Max(_rvMaxKmh, MathUtil.Kmh(-p.U));
        }
        _rvDist = Math.Max(_rvDist, Vec2.Dot(_rvPos - p.Pos, Vec2.FromAngle(p.Angle)));
        if (Nav.Edge >= 0) _rvDev = Math.Max(_rvDev, Math.Abs(Nav.LatOwn - _rvLat));
        if (Nav.Surface == Surface.Sidewalk && !_trKerb)
        {
            _trKerb = true;
            TaskFault("task-reverse", Severity.Minor, "Mounted the kerb while reversing",
                "Reverse slowly and correct early: the back of the car swings the opposite way to the wheel.");
        }
        if (_rvDist >= 8 && Math.Abs(p.U) < 0.2)
        {
            if (_rvDev > 0.6)
                TaskFault("task-reverse", Severity.Minor, $"Drifted {_rvDev:0.0} m off the line while reversing",
                    "Keep the kerb in the same place in your left mirror and small, early corrections on the wheel.");
            if (_rvMaxKmh > 8)
                TaskFault("task-reverse", Severity.Minor, $"Reversed too fast ({_rvMaxKmh:0} km/h)",
                    "Reverse at walking pace, with the clutch or the brake controlling the speed: you can stop at once if somebody appears.");
            if (_rvDist > 18)
                TaskFault("task-reverse", Severity.Minor, $"Reversed much further than asked ({_rvDist:0} m)",
                    "Reverse only as far as necessary: reversing along the road is forbidden beyond a short distance.");
            if (Observing && _rvTime > 2 && _rvLookTime < _rvTime * 0.5)
                TaskFault("task-reverse", Severity.Minor, "Did not look behind while reversing",
                    "While reversing, look mostly over your shoulder and through the rear window, with glances in the mirrors and ahead.");
            if (!_taskFaulted)
                Pass("task-reverse", "Reversed in a straight line", $"{_rvDist:0} m close to the kerb, slowly, looking behind.", "basics");
            _taskPhase = 2;
            Say("Thank you. Move off again when you are ready.");
        }
        else if (Time - _phaseAt > 90)
        {
            TaskFault("task-reverse", Severity.Minor, "Did not complete the reverse",
                "Reverse slowly in a straight line for about 10 metres, looking behind, then stop.");
            EndTask(false);
        }
    }
}
