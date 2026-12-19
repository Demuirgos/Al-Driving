namespace ElDriving.Sim;

/// <summary>What the autopilot has been told to do, on top of driving by the book. The defaults are a careful, correct driver.</summary>
public sealed class PilotPlan
{
    /// <summary>Never faster than this, m/s.</summary>
    public double SpeedCap = double.PositiveInfinity;
    /// <summary>Hold this speed whatever the limit, the signs and the bends say (NaN: drive normally), m/s.</summary>
    public double SpeedSet = double.NaN;
    /// <summary>Drive into junctions and narrow sections without giving way.</summary>
    public bool IgnorePriority;
    public bool IgnorePeople;
    /// <summary>Do not slow down for the vehicles ahead.</summary>
    public bool IgnoreTraffic;
    public bool IgnoreSiren;
    /// <summary>Stop with the front bumper at this distance along the path (NaN: no such stop)...</summary>
    public double StopAt = double.NaN;
    /// <summary>...and move off again after standing there this long, s.</summary>
    public double StopFor = double.PositiveInfinity;
    /// <summary>Brake to a standstill now, this hard (m/s², 0: no).</summary>
    public double BrakeNow;
    /// <summary>Stand still until this time.</summary>
    public double HoldUntil = -1;
    /// <summary>Drive this far to the right (+) or left (-) of the lane centre, m (NaN: where the manoeuvre asks).</summary>
    public double Lateral = double.NaN;
    /// <summary>Go round obstacles and overtake slower vehicles, where and when the rules allow it.</summary>
    public bool MayPass;
    /// <summary>Wanted time gap to the vehicle ahead, s.</summary>
    public double Headway = 2.1;
    public double HornUntil = -1;
    /// <summary>Indicate this way until SignalUntil.</summary>
    public int Signal;
    public double SignalUntil = -1;
    /// <summary>A low-speed manoeuvre (parking) that drives the pedals and the wheel itself, instead of following the path.</summary>
    public Func<double, (InputKeys keys, DriveAxes axes)>? Manoeuvre;
}

/// <summary>
/// The autopilot of the guided drive. The decisions come from the same driver model as the traffic (a "ghost" vehicle on
/// the planned path, see <see cref="UpdateVehicle"/>); they reach the learner's car through its own pedals and steering,
/// so the car behaves as it does in the learner's hands and either can take over from the other at any moment.
/// </summary>
public sealed partial class Simulation
{
    private Vehicle? _pilot;
    private bool _pilotThinking;
    private double _pilotStopped, _pilotSpeedRef;
    public PilotPlan Plan { get; private set; } = new();

    private bool IsPilot(Vehicle v) => ReferenceEquals(v, _pilot);

    private void StartPilot(Path path, double s, double speed)
    {
        _pilot = new Vehicle
        {
            Id = NewId(), Kind = VehicleKind.Car, Path = path, S = s, Speed = speed, Length = Player.Length, Width = Player.Width,
            IsScenario = true, Accel = 2.0, Decel = 2.4, MinGap = 3.2, Reaction = 0.5, SpeedFactor = 0.86
        };
        _pilot.Place();
        _pilotSpeedRef = speed;
    }

    /// <summary>Where the learner's car is along the planned path.</summary>
    private void LocatePilot()
    {
        var g = _pilot!;
        for (int k = 0; k < 4; k++)
        {
            var (p, d) = g.Path.Sample(g.S);
            g.S = MathUtil.Clamp(g.S + MathUtil.Clamp(Vec2.Dot(Player.Pos - p, d), -4, 4), 0, g.Path.Length);
        }
    }

    /// <summary>One tick of the autopilot: what the ghost driver wants to do, turned into keys, pedals and steering.</summary>
    private (InputKeys keys, DriveAxes axes) DrivePilot(double dt)
    {
        var g = _pilot!;
        var p = Player;
        LocatePilot();
        if (Plan.Manoeuvre is { } man)
        {
            _pilotStopped = Math.Abs(p.U) < 0.15 ? _pilotStopped + dt : 0;
            if (Time < Plan.SignalUntil) p.Signal = Plan.Signal;
            return man(dt);
        }
        g.Speed = Math.Max(0, p.U);
        g.Headway = Plan.Headway;
        g.Place();
        _pilotStopped = p.U < 0.15 ? _pilotStopped + dt : 0;
        _pilotThinking = true;
        double lateral = g.Lateral;
        UpdateVehicle(g, dt, dt);
        _pilotThinking = false;

        // Indicators: turns come from the driver model; pulling out and back in are signalled here.
        int signal = g.Signal;
        double shift = g.LateralTarget - lateral;
        if (Math.Abs(shift) > 0.8) signal = shift < 0 ? -1 : 1;
        if (Time < Plan.SignalUntil) signal = Plan.Signal;
        p.Signal = signal;

        var keys = InputKeys.None;
        if (Time < Plan.HornUntil) keys |= InputKeys.Horn;

        // Pedals: the wanted acceleration, plus a correction for what the car has not delivered yet.
        double acc = g.Acc;
        double throttle = 0, brake = 0;
        _pilotSpeedRef = MathUtil.Clamp(_pilotSpeedRef + acc * dt, p.U - 0.8, p.U + 0.8);
        if (acc <= 0.02 && p.U < 0.4) { keys |= InputKeys.Brake; _pilotSpeedRef = 0; }
        else
        {
            double want = acc + 1.6 * (_pilotSpeedRef - p.U) + Gravity * PlayerGrade + 0.13 + p.Profile.Drag * p.U * p.U / p.Mass;
            if (want > 0)
            {
                var prof = p.Profile;
                double ratio = prof.RedlineRpm * Math.PI / 30 / prof.Gears[Math.Clamp(p.Gear, 1, prof.Gears.Length) - 1];
                throttle = MathUtil.Clamp(want * p.Mass / Math.Max(1, TorqueCurve(prof, Math.Max(p.Rpm, prof.IdleRpm)) * ratio * 0.9), 0.04, 1);
            }
            else if (want < -0.25) brake = MathUtil.Clamp(-want / (0.96 * Gravity * p.Profile.BrakeFactor), 0.035, 1);
        }

        // Steering: pure pursuit from the rear axle towards a point further along the path.
        double u = Math.Max(p.U, 0), ahead = Math.Max(3.4, 1.6 + 0.6 * u);
        double sRear = g.S - p.CgToRear;
        var rear = p.Pos - p.Heading * p.CgToRear;
        var (aim, dir) = g.Path.Sample(sRear + ahead);
        aim += dir.Right * (g.Lateral + g.Wander + g.LatVel * Math.Min(0.8, ahead / Math.Max(u, 3)));
        // Aimed in the world, where the bends are (see Warp).
        var to = Warp.ToWorld(aim) - Warp.ToWorld(rear);
        double alpha = Vec2.Cross(Vec2.FromAngle(Warp.AngleToWorld(p.Pos, p.Angle)), to), dist = Math.Max(1, to.Length);
        double delta = Math.Atan(2 * p.Wheelbase * (alpha / dist) / dist) * (1 + u * u * 0.0012);
        double max = Math.Min(p.Profile.MaxSteer / (1 + u / 14), Math.Atan(p.Profile.MaxLat * 1.2 * p.Wheelbase / Math.Max(u * u, 0.01)));
        double steer = MathUtil.Clamp(delta / max, -1, 1);
        if (Math.Abs(steer) < 0.011) steer = 0;
        return (keys, new DriveAxes(steer, throttle, brake));
    }

    // ------------------------------------------------------------------ the whole trip (tests, demonstrations)

    /// <summary>
    /// The autopilot drives an ordinary drive or a drill along its route, as a careful driver: belt on, lights when needed,
    /// signals, the speed the driver model picks. The examiner judges it like anybody else, which is how the tests check
    /// that a correct drive earns no fault (see tests/ElDriving.Tests). It cannot park: give it a trip without a parking task.
    /// </summary>
    public bool Autopilot { get; set; }
    private List<int>? _autoRoute;
    private int _autoFrom = -2;
    private bool _autoDest;

    private (InputKeys keys, DriveAxes axes) DriveAutopilot(double dt)
    {
        var p = Player;
        p.Belt = true;
        if (Darkness >= 0.5 || PoorVisibility) p.Lights = true;
        bool atDest = Route.Count == 0 && !OnCircuit;
        if (Nav.Edge >= 0 && (_pilot is null || !ReferenceEquals(_autoRoute, Route) || _autoFrom != Nav.From || _autoDest != atDest))
        {
            var seq = new List<int> { Nav.From };
            if (Route.Count == 0) seq.Add(Nav.Toward);
            else
            {
                seq.AddRange(Route);
                if (!OnCircuit) seq.Add(DestExitNode(Route[^1]));
            }
            bool ok = seq.All(n => n >= 0);
            for (int k = 0; ok && k + 1 < seq.Count; k++) ok = City.EdgeBetween(seq[k], seq[k + 1]) != null;
            if (ok)
            {
                var path = Path.Build(City, seq);
                double best = double.MaxValue, s = 0;
                for (int i = 0; i + 1 < path.Pts.Count; i++)
                {
                    var a = path.Pts[i]; var ab = path.Pts[i + 1] - a;
                    double t = MathUtil.Clamp(Vec2.Dot(p.Pos - a, ab) / Math.Max(1e-9, Vec2.Dot(ab, ab)), 0, 1);
                    double d = Vec2.Dist(p.Pos, a + ab * t);
                    if (d < best) { best = d; s = path.Cum[i] + (path.Cum[i + 1] - path.Cum[i]) * t; }
                }
                StartPilot(path, s, Math.Max(0, p.U));
                Plan.StopAt = double.NaN;
                if (atDest && Config.Cruise is null)   // a cruise of the trip drives on into the next situation
                {
                    // Stop beside the destination point.
                    double bestD = double.MaxValue, sd = s;
                    for (int i = 0; i < path.Pts.Count; i++)
                        if (Vec2.Dist(path.Pts[i], DestPoint) is var d && d < bestD) { bestD = d; sd = path.Cum[i]; }
                    Plan.StopAt = sd + p.Length / 2;
                    Plan.StopFor = double.PositiveInfinity;
                }
            }
            _autoRoute = Route; _autoFrom = Nav.From; _autoDest = atDest;
        }
        if (_pilot is null) return (InputKeys.Brake, default);
        Plan.MayPass = true;
        var (keys, axes) = DrivePilot(dt);
        // Last look before going on: anything standing across the path (a car stuck in the junction) is waited for.
        if (CrossingBlock() is double block)
        {
            double u = Math.Max(0, p.U);
            double need = u * u / (2 * Math.Max(0.5, block - 2.5));
            if (block < 4 + u * 1.6 || need > 2)
            {
                keys &= ~InputKeys.Up;
                if (u < 0.3) keys |= InputKeys.Brake;
                axes = axes with { Throttle = 0, Brake = Math.Max(axes.Brake, MathUtil.Clamp(need / 7, 0.25, 1)) };
            }
        }
        return (keys, axes);
    }

    /// <summary>Distance along the autopilot's path to the nearest vehicle crossing it or standing across it, if any within reach.</summary>
    internal double? CrossingBlock()
    {
        var g = _pilot!;
        var p = Player;
        double reach = 6 + Math.Max(0, p.U) * 2.2;
        double half = p.Width / 2 + 0.5;
        for (double s = 0; s <= reach; s += 1)
        {
            var (pt, dir) = g.Path.Sample(g.S + p.Length / 2 + s);
            pt += dir.Right * g.Lateral;
            foreach (var v in Vehicles)
            {
                if (v.Done || IsObstacle(v) || Vec2.Dot(v.Heading, dir) > 0.5 && v.Speed > 1) continue;
                if (Vec2.Dist(v.Pos, pt) > v.Length / 2 + 3) continue;
                var rel = pt - v.Pos;
                if (Math.Abs(Vec2.Dot(rel, v.Heading)) < v.Length / 2 + half && Math.Abs(Vec2.Dot(rel, v.Heading.Right)) < v.Width / 2 + half)
                    return s;
            }
        }
        return null;
    }

    // ------------------------------------------------------------------ hooks in the driver model (UpdateVehicle)

    /// <summary>The speed the autopilot aims for, from the one the driver model picked for the road.</summary>
    private double PilotTarget(Vehicle v, double target)
    {
        if (Time < Plan.HoldUntil) return 0;
        if (!double.IsNaN(Plan.SpeedSet)) return Plan.SpeedSet;
        target = Math.Min(target, Plan.SpeedCap);
        if (Autopilot)
        {
            target = Math.Min(target, SightSpeedCap());
            // Standing (or creeping) at a light that is not green: wait for the green, never set off on amber.
            if (Nav.InNode < 0 && Nav.Toward >= 0 && Player.U < 3 && Nav.DistToBox - Player.Length / 2 < 12)
            {
                var n = City.Nodes[Nav.Toward];
                if (City.ControlFor(n, Nav.TravelDir) == ApproachControl.Light && City.LightFor(n, Nav.TravelDir, Time) != LightColor.Green
                    && City.Directed?.Node != n.Id)
                    return 0;
            }
        }
        // Make way for a siren behind: slow right down (the side-step is in PilotLateral).
        if (!Plan.IgnoreSiren && SirenBehind()) target = Math.Min(target, 2.2);
        // Come to a junction where we must give way at a speed that still allows stopping at the line.
        if (!Plan.IgnorePriority && v.Path.NextStop(v.S) is { Roundabout: false } st)
        {
            double want = City.ControlFor(City.Nodes[st.Node], st.DirIn) switch
            {
                ApproachControl.PriorityRight => 5.2, ApproachControl.Yield or ApproachControl.Stop => 6.2, _ => 99
            };
            if (want < 99) target = Math.Min(target, Math.Sqrt(want * want + 2 * 1.6 * Math.Max(0, st.BoxS - v.S - v.Length / 2 - 12)));
        }
        return target;
    }

    private bool SirenBehind()
    {
        foreach (var o in Vehicles)
        {
            if (!o.Siren || Vec2.Dot(o.Heading, Player.Heading) < 0.7) continue;
            double f = Vec2.Dot(o.Pos - Player.Pos, Player.Heading);
            if (f is > -60 and < 8) return true;
        }
        return false;
    }

    /// <summary>The nearest place the autopilot must stop at, as a gap from its front bumper (pedestrians, animals, an ordered stop).</summary>
    private double PilotStopGap(Vehicle v)
    {
        double gap = double.MaxValue, front = v.S + v.Length / 2;
        if (!double.IsNaN(Plan.StopAt))
        {
            if (_pilotStopped > Plan.StopFor) Plan.StopAt = double.NaN;
            else gap = Math.Max(0, Plan.StopAt - front);
        }
        if (Plan.IgnorePeople) return gap;

        const double range = 45;
        foreach (var q in Pedestrians)
        {
            if (q.State is PedState.Done or PedState.Walking) continue;
            if (q.State == PedState.Waiting && !(q.Scenario && (q.OnCrosswalk || q.Animal))) continue;
            if (Vec2.Dist(q.Pos, v.Pos) > range + 10) continue;
            var axis = (q.To - q.From).Normalized;
            for (double s = 0; s < range; s += 0.5)
            {
                var (pt, _) = v.Path.Sample(front + s);
                var rel = pt - q.From;
                double along = Vec2.Dot(rel, axis);
                if (along < 0 || along > (q.To - q.From).Length || Math.Abs(Vec2.Cross(rel, axis)) > 0.4) continue;
                gap = Math.Min(gap, Math.Max(0, s - (q.Animal ? 9 : 2.8)));
                break;
            }
        }
        return gap;
    }

    private void PilotLateral(Vehicle v)
    {
        if (!double.IsNaN(Plan.Lateral)) { v.LateralTarget = Plan.Lateral; return; }
        if (v.Bypass != null) return;
        v.LateralTarget = !Plan.IgnoreSiren && SirenBehind() && KerbClear(v, 16) ? 0.7 : 0;
    }
}
