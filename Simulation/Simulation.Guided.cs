namespace ElDriving.Sim;

public enum GuidedPhase
{
    /// <summary>The autopilot drives up to the situation.</summary>
    Approach,
    /// <summary>Time stands still: the learner answers or takes the wheel.</summary>
    Decision,
    /// <summary>The autopilot carries out the answer.</summary>
    Playing,
    /// <summary>Time still stands still: three seconds to get ready to drive.</summary>
    Countdown,
    /// <summary>The learner drives.</summary>
    Driving,
    /// <summary>The situation is over: time stands still behind the verdict.</summary>
    Verdict
}

/// <summary>How a situation ended.</summary>
/// <param name="Answer">The answer picked (0 is the right one), or -1 when the learner drove.</param>
/// <param name="Braked">The instructor's pedals stopped the car just before an impact.</param>
/// <param name="Faults">What was wrong, the point of the situation first.</param>
/// <param name="Remarks">Faults beside the point, and good points, when the learner drove.</param>
public sealed record GuidedOutcome(bool Correct, int Answer, bool Braked, IReadOnlyList<DriveEvent> Faults, IReadOnlyList<DriveEvent> Remarks);

/// <summary>A situation set up in the world: the road, the moment of the question, what each answer does, and when it is over.</summary>
public sealed class Stage
{
    public required Path Path { get; set; }
    public double StartS, Speed = 9, StartLateral;
    /// <summary>The question comes when the front bumper gets here...</summary>
    public double DecideS;
    /// <summary>...or, if set, when this is true.</summary>
    public Func<bool>? DecideWhen;
    /// <summary>The situation is over when the front bumper gets here...</summary>
    public double EndS;
    /// <summary>...or when this is true...</summary>
    public Func<bool>? Done;
    /// <summary>...or this long after the question, s.</summary>
    public double TimeLimit = 28;
    /// <summary>Things that happen when the front bumper gets somewhere (before or after the question).</summary>
    public List<(double s, Action act)> Cues { get; } = new();
    /// <summary>What the autopilot does for each answer.</summary>
    public Action[] Do { get; } = new Action[3];
    /// <summary>Every tick after the question, whoever drives.</summary>
    public Action? Each;
    /// <summary>Right before the question appears.</summary>
    public Action? OnDecide;
    /// <summary>The one to point at while the question is shown.</summary>
    public Func<IRoadUser?>? Mark;
    /// <summary>The way is ours: standing still before this point is hesitation (NaN: waiting is fine).</summary>
    public double NoStopBefore = double.NaN;
    /// <summary>Before this point one must be ready to brake: speeding up is a mistake (NaN: no such point).</summary>
    public double NoRushBefore = double.NaN;
    /// <summary>Above this speed (km/h), a few seconds after the question, the learner drives too fast for the conditions.</summary>
    public double MaxKmh = double.PositiveInfinity;
}

/// <summary>The guided drive: one staged situation, from the run-up to the verdict.</summary>
public sealed partial class Simulation
{
    public Situation? Situation { get; private set; }
    public GuidedPhase GuidedPhase { get; private set; }
    public GuidedOutcome? Outcome { get; private set; }
    /// <summary>Seconds before the learner has the wheel.</summary>
    public double Countdown { get; private set; }
    /// <summary>The first number free for the road users of the next situation.</summary>
    public int NextId => _nextId;

    private Stage _stage = null!;
    private int _answer = -1, _decisionEvents;
    private int _script = -1;   // the answer the autopilot is carrying out
    private double _decidedSpeed, _decidedAt, _endAt = double.NaN, _noStopTime, _fastTime;
    private bool _braked;

    private void ApplySituationConfig()
    {
        Situation = Situations.Get(Config.Situation);
        if (Situation is null) return;
        Config.Tour = false;
        Config.Parking = 0;
        Config.DayNight = false;
        Config.Behaviour = 0;
        Config.Traffic = 1;
        Config.Probationary = false;
        Config.Day = 2;
        Config.Season = 2;
        Config.TimeOfDay = Situation.TimeOfDay;
        Config.Weather = Situation.Weather;
        Config.Transmission = Transmission.Automatic;
        Config.Lessons = new HashSet<string>();
        Player.SetModel(CarModel.Sedan);
    }

    private void SetupSituation()
    {
        Player.Belt = true;
        Player.Lights = Situation!.Weather != 0;
        _beltChecked = _movedOff = true;
        OnCircuit = true;   // no destination to mark
        _stage = BuildStage(Situation.Id);
        var st = _stage;
        var (p, d) = st.Path.Sample(st.StartS);
        Player.Pos = p + d.Right * st.StartLateral;
        Player.Angle = d.Angle;
        Player.Speed = st.Speed;
        StartPilot(st.Path, st.StartS, st.Speed);
        _pilot!.Lateral = _pilot.LateralTarget = st.StartLateral;
        UpdateNav(initial: true);
    }

    /// <summary>The route shown to the learner is the scripted one.</summary>
    private bool SituationRoute()
    {
        if (Situation is null) return false;
        var seq = _stage.Path.NodeSeq;
        Edge? dest = null;
        for (int k = 1; k + 1 < seq.Count; k++)
            if (seq[k] == Nav.Toward && seq[k - 1] == Nav.From)
            {
                Route = seq.GetRange(k, seq.Count - 1 - k);
                dest = City.EdgeBetween(seq[^2], seq[^1]);
                break;
            }
        if (dest == null)
        {
            // Off the script: just the next junction.
            Route = new List<int> { Nav.Toward };
            dest = City.Edges[City.Nodes[Nav.Toward].Edges.FirstOrDefault(e => e != Nav.Edge, Nav.Edge)];
        }
        DestEdge = dest.Id;
        DestPoint = Mid(dest);
        return true;
    }

    /// <summary>The world is frozen behind a question, the countdown or the verdict.</summary>
    public bool TimeStandsStill => Situation != null && GuidedPhase is GuidedPhase.Decision or GuidedPhase.Countdown or GuidedPhase.Verdict;

    /// <summary>Where the renderer draws the marker over the one the question is about.</summary>
    private double[] MarkFrame()
    {
        if (GuidedPhase is not (GuidedPhase.Decision or GuidedPhase.Countdown) || _stage.Mark?.Invoke() is not { } u) return [];
        double h = u is Vehicle v ? v.Length > 6.5 ? 4.2 : v.Length < 3 ? 2.2 : 2 : u is Track ? 4.4 : 2.1;
        return [Math.Round(u.Pos.X, 2), Math.Round(u.Pos.Y, 2), h];
    }

    // ------------------------------------------------------------------ what the page asks for

    /// <summary>The learner picked an answer: the autopilot carries it out.</summary>
    public void AnswerSituation(int answer)
    {
        if (GuidedPhase != GuidedPhase.Decision) return;
        _answer = _script = answer;
        Begin(GuidedPhase.Playing);
        // Some answers cannot be shown on the road (a question of knowledge, a manoeuvre): straight to the verdict.
        if (_stage.Do[answer] is { } act) act(); else Finish();
    }

    /// <summary>The learner wants to drive it.</summary>
    public void TakeTheWheel()
    {
        if (GuidedPhase != GuidedPhase.Decision || Situation!.ChoiceOnly) return;
        _answer = -1;
        Countdown = 3;
        GuidedPhase = GuidedPhase.Countdown;
    }

    private void Begin(GuidedPhase phase)
    {
        GuidedPhase = phase;
        _decisionEvents = Events.Count;
        _decidedAt = Time;
        _lastFault.Clear();       // what happened on the way here does not hide what happens now
        _decidedSpeed = Player.U;
        _noLightsTime = _speedTime = _tailTime = 0;
        _emergencyId = -1;
        _speedFlagged = false;
    }

    // ------------------------------------------------------------------ the tick

    /// <summary>Before the physics: who drives? False when time stands still.</summary>
    private bool BeginSituationTick(double dt, ref InputKeys keys, ref DriveAxes axes)
    {
        switch (GuidedPhase)
        {
            case GuidedPhase.Approach or GuidedPhase.Playing:
                (keys, axes) = DrivePilot(dt);
                return true;
            case GuidedPhase.Driving:
                LocatePilot();
                return true;
            case GuidedPhase.Countdown:
                Countdown -= dt;
                if (Countdown <= 0) Begin(GuidedPhase.Driving);
                break;
        }
        _prevKeys = keys;   // a key held through the pause is not a new press
        NewEvents.Clear();
        return false;
    }

    /// <summary>Seconds of driving since the question was answered.</summary>
    private double SinceDecision => Time - _decidedAt;

    /// <summary>The length of this tick, for the stages' <see cref="Stage.Each"/>.</summary>
    private double Dt;

    private void EndSituationTick(double dt)
    {
        Dt = dt;
        Rail?.Step(dt);
        MaintainTraffic();
        UpdateGuidance();
        double front = _pilot!.S + Player.Length / 2;
        for (int k = 0; k < _stage.Cues.Count; k++)
        {
            var (s, act) = _stage.Cues[k];
            if (front < s) continue;
            _stage.Cues.RemoveAt(k--);
            act();
        }
        if (GuidedPhase == GuidedPhase.Approach)
        {
            if (_stage.DecideWhen?.Invoke() ?? front >= _stage.DecideS)
            {
                _stage.OnDecide?.Invoke();
                GuidedPhase = GuidedPhase.Decision;
            }
            return;
        }

        _stage.Each?.Invoke();
        bool drives = GuidedPhase == GuidedPhase.Driving;
        if (drives) JudgeSituation(dt, front);
        if (drives && ParkTask != ParkKind.None) CheckParking(dt);
        if (ImpactAhead())
        {
            _braked = true;
            Finish();
            return;
        }
        // After a serious mistake, let it sink in for a moment, then talk about it.
        if (double.IsNaN(_endAt) && Events.Skip(_decisionEvents).Any(e => e.Severity == Severity.Eliminatory || IsPoint(e) && (e.Severity == Severity.Serious || e.Code == "hesitation")))
            _endAt = Time + 1.3;
        bool over = front >= _stage.EndS || (_stage.Done?.Invoke() ?? false) || SinceDecision > _stage.TimeLimit || Time >= _endAt
            || _answer > 0 && SinceDecision > 4 && _pilotStopped > 3.5
            || drives && Vec2.Dist(_pilot.Path.Sample(_pilot.S).pos, Player.Pos) > 14;
        if (over) Finish();
    }

    private bool IsPoint(DriveEvent e) => Situation!.IsFocus(e.Code) || e.Code.StartsWith("guided-", StringComparison.Ordinal);

    /// <summary>What the examiner's general rules do not cover.</summary>
    private void JudgeSituation(double dt, double front)
    {
        if (front < _stage.NoStopBefore && Math.Abs(Player.U) < 0.4)
        {
            _noStopTime += dt;
            if (_noStopTime > 4)
                Fault("hesitation", Severity.Minor, "Hesitation: the way was yours",
                    "You stopped although you had priority. Go on at a moderate speed, ready to brake.", Situation!.Lesson, 60);
        }
        if (front < _stage.NoRushBefore && Player.U > Math.Max(_decidedSpeed, 6.5) + 2.8)
            Fault("guided-rush", Severity.Serious, "Sped up where you should be ready to brake",
                "Even when the way is yours, do not accelerate towards a danger. At a steady speed you can still stop if the other driver makes a mistake.", Situation!.Lesson, 60);
        if (MathUtil.Kmh(Player.U) > _stage.MaxKmh && SinceDecision > 6)
        {
            _fastTime += dt;
            if (_fastTime > 1.5)
                Fault("guided-speed", Severity.Serious, "Too fast for the conditions",
                    "Slow down until you can stop comfortably within the distance you can see.", Situation!.Lesson, 60);
        }
    }

    /// <summary>The instructor's pedals: the car is about to hit somebody.</summary>
    private bool ImpactAhead()
    {
        var p = Player;
        var vel = p.Heading * p.U + p.Heading.Right * p.V;
        bool Hits(IRoadUser u, double l, double w)
        {
            var uv = u.Heading * u.Speed;
            if ((vel - uv).Length < 2 || Vec2.Dist(u.Pos, p.Pos) > 25) return false;
            foreach (double t in new[] { 0.12, 0.28 })
                if (BoxContact(p.Pos + vel * t, p.Heading, p.Length, p.Width, u.Pos + uv * t, u.Heading, l, w) != null) return true;
            return false;
        }
        // In the trip a wrong answer ends as it would on the road: in a crash with the other vehicle.
        if (!Config.Trip)
            foreach (var v in Vehicles)
                if (Hits(v, v.Length, v.Width) && !Apart(p, v)) return true;
        if (Rail is { HasTrain: true } r && Math.Abs(p.U) > 0.5)
            foreach (double t in new[] { 0.15, 0.4, 0.8 })
                if (BoxContact(p.Pos + vel * t, p.Heading, p.Length, p.Width, r.Pos + r.Heading * (r.Speed * t), r.Heading, r.Length + 1, r.Width + 0.6) != null) return true;
        if (Math.Abs(p.U) < 1) return false;
        foreach (var q in Pedestrians)
            if (q.State is PedState.Crossing or PedState.Waiting && Hits(q, 0.6, 0.6)) return true;
        return false;
    }

    private void Finish()
    {
        GuidedPhase = GuidedPhase.Verdict;
        var since = Events.Skip(_decisionEvents).ToList();
        var bad = since.Where(e => e.Severity >= Severity.Minor).ToList();
        if (_answer >= 0)
        {
            var shown = _answer == 0 ? [] : bad.Where(e => IsPoint(e) || e.Severity == Severity.Eliminatory).ToList();
            Outcome = new GuidedOutcome(_answer == 0, _answer, _braked, shown, []);
            return;
        }
        var point = bad.Where(e => IsPoint(e) || e.Severity >= Severity.Serious).OrderByDescending(IsPoint).ToList();
        if (point.Count == 0 && !_braked && SinceDecision > _stage.TimeLimit && Math.Abs(Player.U) < 0.4)
            point.Add(new DriveEvent(Time, Severity.Minor, "hesitation", "The situation was not finished",
                "You stayed where you were. Once the way is clear, drive on.", Situation!.Lesson));
        Outcome = new GuidedOutcome(point.Count == 0 && !_braked, -1, _braked, point, since.Except(point).Where(e => e.Severity != Severity.Info).ToList());
    }
}
