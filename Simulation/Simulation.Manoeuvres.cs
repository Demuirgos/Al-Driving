namespace ElDriving.Sim;

/// <summary>
/// Two exam manoeuvres practised as drills: the hill start (stop on the slope, move off without rolling back or
/// stalling) and the reverse round a corner into a side road on the right.
/// </summary>
public sealed partial class Simulation
{
    // ------------------------------------------------------------------ hill start

    private double _hillStillSince = -1;
    private Vec2 _hillStopAt;
    private bool _hillArmed;
    private int _hillEventsAt;
    private double _hillAskAt = 12;

    private void JudgeHillStart()
    {
        double speed = Player.Speed;
        bool uphill = PlayerGrade > 0.035;
        // The junctions are level: on the climb between them the examiner asks for a stop at the kerb.
        if (!_hillArmed && uphill && speed > 3 && Time > _hillAskAt && Nav.InNode < 0 && Nav.DistToBox > 25)
        {
            _hillAskAt = Time + 40;
            AddEvent(new DriveEvent(Time, Severity.Info, "hill-ask", "Pull in and stop on the hill",
                "Signal right, stop at the kerb here on the slope, then move off again up the hill: signal left, mirror, blind spot.", "basics"));
        }
        if (speed < 0.1 && uphill)
        {
            if (_hillStillSince < 0) _hillStillSince = Time;
            if (!_hillArmed && Time - _hillStillSince > 1.5)
            {
                _hillArmed = true; _hillStopAt = Player.Pos; _hillEventsAt = Events.Count;
                AddEvent(new DriveEvent(Time, Severity.Info, "hill-stopped", "Stopped on the hill",
                    Player.Transmission == Transmission.Clutch
                        ? "Hold the car on the foot brake. To go: a little throttle, clutch up to the biting point, then release the brake as the car pulls."
                        : "Hold the car on the foot brake. To go: move your foot to the throttle quickly and smoothly, before it rolls back.",
                    "basics"));
            }
            return;
        }
        _hillStillSince = -1;
        if (!_hillArmed) return;
        double moved = Vec2.Dot(Player.Pos - _hillStopAt, Player.Heading);
        if (moved > 4 || moved < -1.5)
        {
            _hillArmed = false;
            DrillDone++;
            bool clean = !Events.Skip(_hillEventsAt).Any(ev => ev.Severity >= Severity.Minor && ev.Code is "rollback" or "stalled" or "harsh-brake" or "collision");
            if (moved > 0 && clean && !Events.Skip(_hillEventsAt).Any(ev => ev.Code == "hill-start"))
                Pass("hill-start", "Clean hill start", "You moved off up the slope without rolling back or stalling.", "basics");
            else if (moved < 0 && !Events.Skip(_hillEventsAt).Any(ev => ev.Code == "rollback"))
                Fault("rollback", Severity.Serious, "Rolled back on the hill start",
                    "Hold the car on the brake until the engine pulls: with a clutch, find the biting point first; then release the brake.", "basics", 5);
        }
    }

    // ------------------------------------------------------------------ reverse round a corner

    private enum ReverseStep { None, Asked, Reversing }
    private ReverseStep _revStep;
    private int _revNode = -1, _revSide = -1, _revEventsAt;
    private double _revNextAt = 20, _revAskedAt, _revFast, _revStillAt = -1;
    private bool _revKerb;

    /// <summary>The learner is doing the reverse: reversing on the road is the exercise, not a fault.</summary>
    private bool ReversingTask => _revStep != ReverseStep.None;

    private void JudgeReverseCorner(double dt)
    {
        switch (_revStep)
        {
            case ReverseStep.None:
            {
                if (Time < _revNextAt || Nav.InNode >= 0 || Nav.Edge < 0 || Nav.DistToBox < 30 || Nav.DistToBox > 70) return;
                var n = City.Nodes[Nav.Toward];
                if (n.Degree < 3 || n.Roundabout) return;
                int next = NextAfterToward();
                // The side road on the right, not the way the route goes.
                foreach (var id in n.Edges)
                {
                    var e = City.Edges[id];
                    int m = e.Other(n.Id);
                    if (m == Nav.From || m == next) continue;
                    var d = (City.Nodes[m].Pos - n.Pos).Normalized;
                    if (Vec2.Cross(Nav.TravelDir, d) <= 0.9 || !e.Allows(n.Id) || !e.Allows(m)) continue;
                    _revNode = n.Id; _revSide = m; _revStep = ReverseStep.Asked; _revEventsAt = Events.Count;
                    _revKerb = false; _revFast = 0; _revStillAt = -1; _revAskedAt = Time;
                    AddEvent(new DriveEvent(Time, Severity.Info, "reverse-asked", "Reverse into the road on the right",
                        "Drive past the side road on your right and stop close to the kerb, about two car lengths beyond it. Then look all round and reverse slowly round the corner, keeping close to the kerb, until you are well into the side road.",
                        "parking"));
                    return;
                }
                return;
            }
            case ReverseStep.Asked:
            case ReverseStep.Reversing:
            {
                var p = Player;
                if (p.U < -0.3)
                {
                    if (_revStep == ReverseStep.Asked)
                    {
                        _revStep = ReverseStep.Reversing;
                        if (Observing && !LookedLeft(6) && !LookedRight(6))
                            Fault("reverse-look", Severity.Minor, "Reversed without looking round",
                                "Before and while reversing, look all round: over both shoulders and through the rear window. A pedestrian may be crossing the side road.",
                                "observation", 20);
                    }
                    _revFast = -p.U > 2.2 ? _revFast + dt : 0;
                    if (_revFast > 1)
                    {
                        _revFast = -10;
                        Fault("reverse-speed", Severity.Minor, "Reversed too fast",
                            "Reverse at walking pace: you can stop at once and correct the line.", "parking", 20);
                    }
                    if (Nav.Surface == Surface.Sidewalk && !_revKerb)
                    {
                        _revKerb = true;
                        Fault("reverse-kerb", Severity.Minor, "Mounted the kerb while reversing",
                            "Turn the wheel a little later and less: follow the kerb at about 30 cm without touching it.", "parking", 20);
                    }
                }
                // Gave up: drove away from it.
                bool far = Vec2.Dist(p.Pos, City.Nodes[_revNode].Pos) > 110;
                if (far || Time - _revAskedAt > 240)
                {
                    _revStep = ReverseStep.None; _revNextAt = Time + 15;
                    if (far) AddEvent(new DriveEvent(Time, Severity.Info, "reverse-missed", "Reverse not done",
                        "Stop just past the side road, then reverse into it. The examiner will ask again at the next one.", "parking"));
                    return;
                }
                // In: on the side road, well past the corner, nose towards the junction, stopped.
                var side = City.EdgeBetween(_revNode, _revSide);
                if (_revStep != ReverseStep.Reversing || side == null || Nav.Edge != side.Id || Nav.InNode >= 0 || Nav.Toward != _revNode) return;
                if (Nav.DistToBox < 7 || p.Speed > 0.1) { _revStillAt = -1; return; }
                if (_revStillAt < 0) { _revStillAt = Time; return; }
                if (Time - _revStillAt < 1) return;
                double gap = side.Half - (Nav.LatOwn + p.Width / 2);
                bool straight = Vec2.Dot(p.Heading, Nav.TravelDir) > 0.96;
                DrillDone++;
                _revStep = ReverseStep.None; _revNextAt = Time + 10;
                if (gap > 1.2)
                    Fault("reverse-wide", Severity.Minor, $"Ended {gap:0.0} m from the kerb",
                        "Keep close to the kerb all the way round: within about 50 cm, parallel to it.", "parking", 5);
                else if (!straight)
                    Fault("reverse-angle", Severity.Minor, "Ended at an angle to the kerb",
                        "Straighten up as the car comes round: finish parallel to the kerb.", "parking", 5);
                else if (!Events.Skip(_revEventsAt).Any(ev => ev.Severity >= Severity.Minor))
                    Pass("reverse-corner", "Reversed round the corner",
                        $"Slowly, close to the kerb ({Math.Max(0, gap) * 100:0} cm) and straight, well into the side road.", "parking");
                return;
            }
        }
    }

    /// <summary>The drill-specific manoeuvres, each tick.</summary>
    private void DrillManoeuvres(double dt)
    {
        if (Drill is null || Finished) return;
        if (Drill.Id == "hill-start") JudgeHillStart();
        else if (Drill.Id == "reverse-corner") JudgeReverseCorner(dt);
    }
}
