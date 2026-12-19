namespace ElDriving.Sim;

/// <summary>
/// The learner's vehicle: how the controls reach the machine (pedals, steering or leaning, gears and clutch) and how
/// the machine answers (engine, brakes, tyres on whatever the road is covered with). Every figure that differs between
/// a scooter and a 16-tonne lorry comes from its <see cref="CarModelProfile"/>.
/// </summary>
public sealed partial class Simulation
{
    private const double Gravity = 9.81;

    // What the road offers each axle this tick, and what it costs to plough through (see Simulation.Surface.cs).
    private double _muF = 1, _muR = 1, _roadDrag;
    private bool _neutralNoted, _stallNoted, _airNoted, _fadeNoted;
    private double _slideTime, _neutralRev;

    private void UpdatePlayer(double dt, InputKeys keys, InputKeys pressed, DriveAxes axes)
    {
        var p = Player;
        var prof = p.Profile;
        PlayerZ = City.HeightAt(p.Pos);
        PlayerGrade = City.GradeAt(p.Pos, p.Heading, City.LearnerAlongX);
        ReadSurface(p);

        if (p.Fallen) { keys = InputKeys.None; pressed = InputKeys.None; axes = default; }
        bool hand = keys.HasFlag(InputKeys.Brake) && !prof.TwoWheeler;
        UpdatePedals(p, dt, keys, axes);
        UpdateGears(p, dt, keys, pressed, axes);
        UpdateSteering(p, dt, keys, axes);
        UpdateBrakes(p, dt, keys);
        p.Braking = p.BrakePedal > 0.05 || p.RearBrake > 0.05 || hand;

        var old = (p.Pos, p.Angle, p.U, p.V, p.R);
        double u0 = p.U, v0 = p.V;

        // Integrate in short steps: the tyre forces are stiff at low speed.
        int n = Math.Max(1, (int)Math.Ceiling(dt / 0.008));
        double h = dt / n, slip = 0;
        p.AbsActive = p.EscActive = false;
        // The car moves in the world as it is seen, where the roads curve; everything else works on the plan (see Warp).
        (p.Pos, p.Angle) = (Warp.ToWorld(old.Pos), Warp.AngleToWorld(old.Pos, old.Angle));
        var at = (p.Pos, p.Angle);
        for (int k = 0; k < n; k++) slip = Math.Max(slip, StepCar(p, h, hand));
        if (at == (p.Pos, p.Angle)) (p.Pos, p.Angle) = (old.Pos, old.Angle);
        else
        {
            var plan = Warp.ToPlan(p.Pos);
            (p.Pos, p.Angle) = (plan, Warp.AngleToPlan(plan, p.Angle));
        }
        // A gust of side wind nudges the vehicle across its lane at speed (open roads; see UpdateWeather).
        if (p.U > 8 && GustAcc != 0) p.V += GustAcc * prof.WindFactor * dt * MathUtil.Clamp((p.U - 8) / 14, 0, 1);
        p.Slip += (slip - p.Slip) * Math.Min(1, dt * 8);
        if (p.AbsActive) p.AbsAt = Time;
        if (p.EscActive) p.EscAt = Time;

        p.LongAcc = (p.U - u0) / Math.Max(dt, 1e-4) - p.V * p.R;
        p.LatAcc = p.U * p.R + (p.V - v0) / Math.Max(dt, 1e-4);
        DistanceDriven += Vec2.Dist(old.Pos, p.Pos);

        if (prof.TwoWheeler) UpdateBalance(p, dt, slip);
        NoteMachine(p, dt);
        RideBumps(dt);
        ResolveWorldCollisions(old);
        BarrierCollisions();
    }

    // ------------------------------------------------------------------ controls

    /// <summary>
    /// Pedals: keys press them progressively, as a foot would (a tap is a light touch, holding is firm); a trigger sets
    /// them directly. With an automatic, the brake key selects reverse from a standstill; with a manual it only brakes.
    /// </summary>
    private static void UpdatePedals(PlayerCar p, double dt, InputKeys keys, DriveAxes axes)
    {
        bool up = keys.HasFlag(InputKeys.Up), down = keys.HasFlag(InputKeys.Down);
        double gas = axes.Throttle > 0.03 ? Math.Min(1, axes.Throttle) : 1;
        double foot = axes.Brake > 0.03 ? Math.Min(1, axes.Brake) : 1;
        bool gasKey = up && !down, brakeKey = down;
        if (p.Transmission == Transmission.Automatic)
        {
            bool wantFwd = up && !down, wantBack = down && !up;
            brakeKey = (wantBack && p.U > 0.3) || (wantFwd && p.U < -0.3) || (up && down);
            gasKey = (wantFwd && p.U >= -0.3) || (wantBack && p.U <= 0.3);
            if (wantBack) gas = foot; else if (wantFwd && brakeKey) foot = gas;
            if (gasKey)
            {
                int dir = wantFwd ? 1 : -1;
                if (dir < 0 && p.Gear > 0 && Math.Abs(p.U) < 0.3) { p.Gear = -1; p.Throttle = 0; }
                if (dir > 0 && p.Gear <= 0 && Math.Abs(p.U) < 0.3) { p.Gear = 1; p.Throttle = 0; }
            }
        }
        // A wrist is gentler with a motorcycle's throttle than a foot with a car's.
        double press = p.Profile.TwoWheeler ? 0.9 : 1.4;
        p.Throttle = gasKey ? Toward(p.Throttle, gas, (axes.Throttle > 0.03 ? 6 : press) * dt, 6 * dt) : Math.Max(0, p.Throttle - 4.5 * dt);
        if (brakeKey) p.BrakePedal = Math.Max(Math.Min(0.22, foot), Toward(p.BrakePedal, foot, (axes.Brake > 0.03 ? 7 : 1.5) * dt, 6 * dt));
        else p.BrakePedal = Math.Max(0, p.BrakePedal - 6 * dt);
        // On a motorcycle the brake key is the lever (front wheel) and the handbrake key the foot pedal (rear wheel).
        bool rear = p.Profile.TwoWheeler && keys.HasFlag(InputKeys.Brake);
        p.RearBrake = rear ? Math.Min(1, Math.Max(0.25, p.RearBrake + 1.6 * dt)) : Math.Max(0, p.RearBrake - 6 * dt);
    }

    private static double Toward(double v, double target, double up, double down) =>
        v < target ? Math.Min(target, v + up) : Math.Max(target, v - down);

    private void UpdateGears(PlayerCar p, double dt, InputKeys keys, InputKeys pressed, DriveAxes axes)
    {
        var prof = p.Profile;
        if (p.ShiftTimer > 0) p.ShiftTimer -= dt;
        // A real clutch pedal (a steering wheel set): the driver's foot is the ramp.
        if (p.Transmission == Transmission.Clutch && axes.Clutch is double pedal) p.ClutchPedal = Math.Clamp(pedal, 0, 1);
        else
        {
            // The foot comes off the clutch more slowly than it goes down.
            bool clutch = p.Transmission == Transmission.Clutch && keys.HasFlag(InputKeys.Clutch);
            p.ClutchPedal = clutch ? Math.Min(1, p.ClutchPedal + 7 * dt) : Math.Max(0, p.ClutchPedal - 1.3 * dt);
        }

        if (p.Transmission != Transmission.Automatic)
        {
            // An H-pattern shifter names the gear (held there, a refused gear grinds until the clutch goes down);
            // otherwise the change up / down keys step to the next one.
            int step = pressed.HasFlag(InputKeys.ShiftUp) ? 1 : pressed.HasFlag(InputKeys.ShiftDown) ? -1 : 0;
            int to = axes.Gear is int lever ? lever : p.Gear + step;
            if (to != p.Gear && to >= -1 && to <= prof.Gears.Length)
            {
                bool down = to < p.Gear;
                bool tooFast = to == -1 ? Math.Abs(p.U) > 0.6 : to > 0 && (p.U < -0.6 || (down && RpmIn(prof, to, p.U) > prof.RedlineRpm * 1.04));
                // A lever slips out of gear into neutral without the clutch.
                bool clutchUp = p.Transmission == Transmission.Clutch && p.ClutchPedal < 0.5 && !p.Stalled && !(axes.Gear == 0);
                if (tooFast || clutchUp) p.GrindAt = Time;
                else
                {
                    p.Gear = to;
                    if (p.Transmission == Transmission.Manual && Math.Abs(p.U) > 1) p.ShiftTimer = prof.ShiftTime;
                }
            }
        }
        else if (p.Gear > 0 && !prof.Cvt)
        {
            // Changes up early for a light foot, holds the gear for a heavy one, and kicks down when more pull is wanted.
            double x = RpmIn(prof, p.Gear, p.U) / prof.RedlineRpm;
            // Off the throttle it stays in gear, so that the engine helps to slow down.
            double upAt = p.Throttle < 0.05 ? p.BrakePedal > 0.05 ? 2 : 0.7 : 0.44 + 0.46 * p.Throttle;
            if (p.ShiftTimer <= 0)
            {
                if (p.Gear < prof.Gears.Length && x > upAt && RpmIn(prof, p.Gear + 1, p.U) > prof.IdleRpm * 1.35) { p.Gear++; p.ShiftTimer = prof.ShiftTime; }
                else if (p.Gear > 1)
                {
                    double below = RpmIn(prof, p.Gear - 1, p.U) / prof.RedlineRpm;
                    if (x < Math.Max(prof.IdleRpm / prof.RedlineRpm * 1.25, 0.2) || (p.Throttle > 0.85 && below < 0.7)) { p.Gear--; p.ShiftTimer = prof.ShiftTime * 0.8; }
                }
            }
        }

        // With a clutch pedal the revs belong to the engine's own inertia (see ClutchForce); otherwise they follow the wheels.
        if (p.Transmission == Transmission.Clutch) { RestartEngine(p, keys); return; }
        if (p.EngineFailed) { p.Rpm = 0; return; }
        double wheel = p.Gear == 0 ? 0 : RpmIn(prof, p.Gear, p.U);
        double target;
        if (prof.Cvt && p.Gear > 0) target = prof.IdleRpm + (p.Throttle > 0.05 ? prof.RedlineRpm * (0.25 + 0.3 * p.Throttle) : 0) + wheel * 0.2;
        else if (p.Gear == 0) target = prof.IdleRpm + (prof.RedlineRpm * 0.95 - prof.IdleRpm) * p.Throttle;
        // The clutch slips off the line: the revs rise with the throttle until the vehicle catches up.
        else target = Math.Max(wheel, prof.IdleRpm + p.Throttle * (Math.Abs(p.U) < 4 ? 0.28 * prof.RedlineRpm : 0));
        if (p.ShiftTimer > 0) target = Math.Max(prof.IdleRpm, p.Rpm * 0.92);
        p.Rpm += (Math.Clamp(target, prof.IdleRpm, prof.RedlineRpm) - p.Rpm) * Math.Min(1, dt * 9);
    }

    private static double RpmIn(CarModelProfile prof, int gear, double u) =>
        Math.Abs(u) / (gear < 0 ? prof.ReverseTop * 1.3 : prof.Gears[Math.Clamp(gear, 1, prof.Gears.Length) - 1]) * prof.RedlineRpm;

    private static void RestartEngine(PlayerCar p, InputKeys keys)
    {
        if (p.EngineFailed) { p.Stalled = true; p.Rpm = 0; return; }
        if (p.Stalled && (p.Gear == 0 || p.ClutchPedal > 0.8) && keys.HasFlag(InputKeys.Up)) { p.Stalled = false; p.Rpm = p.Profile.IdleRpm * 1.2; }
    }

    /// <summary>
    /// Steering. A car's wheels are turned by a driver who needs time to do it: slower in a lorry, with a lock that
    /// shrinks with speed, centring itself only while the vehicle rolls. A motorcycle is steered by leaning it.
    /// </summary>
    private void UpdateSteering(PlayerCar p, double dt, InputKeys keys, DriveAxes axes)
    {
        if (p.Fallen) { p.Steer = p.BarSteer = p.LeanVel = 0; return; }
        var prof = p.Profile;
        bool analog = Math.Abs(axes.Steer) > 0.01;
        double input = analog ? MathUtil.Clamp(axes.Steer, -1, 1)
            : (keys.HasFlag(InputKeys.Left) ? -1 : 0) + (keys.HasFlag(InputKeys.Right) ? 1 : 0);
        double spd = Math.Abs(p.U), v2 = Math.Max(p.U * p.U, 0.01);
        // A knocked wheel pulls to the side that was hit.
        double pull = MathUtil.Clamp((p.Damage.Right - p.Damage.Left) * 0.035 * Math.Min(1, p.Damage.Front + 0.4), -0.04, 0.04) * Math.Min(1, spd / 5);
        double lock_ = prof.MaxSteer / (1 + spd / 14);
        double centre = MathUtil.Clamp(spd / 2.5, 0, 1);   // the wheel stays where it was left when standing still
        double rate = (input == 0 ? prof.SteerRate * 1.6 * centre : prof.SteerRate) / (1 + spd / 15);

        if (!prof.TwoWheeler)
        {
            double max = Math.Min(lock_, Math.Atan(prof.MaxLat * (analog ? 1.2 : 1) * prof.Wheelbase / v2));
            p.Steer += MathUtil.Clamp(input * max + pull - p.Steer, -rate * dt, rate * dt);
            return;
        }

        p.BarSteer += MathUtil.Clamp(input * lock_ + pull - p.BarSteer, -rate * dt, rate * dt);
        double w = p.U > 0 ? MathUtil.Clamp((spd - 2.5) / 3.5, 0, 1) : 0;
        // How far the rider wants to lean: a key asks for a brisk bend, a stick for all the machine can do.
        double most = Math.Min(analog ? prof.MaxLean : Math.Min(prof.MaxLean, 0.56), Math.Atan(v2 * Math.Tan(prof.MaxSteer) / (Gravity * prof.Wheelbase)));
        double want = MathUtil.Clamp(input * most + pull * 2 + GustAcc * prof.WindFactor * 0.03 * centre, -prof.MaxLean, prof.MaxLean);
        // The machine answers like a damped pendulum: the bars are pushed the other way first, then it drops into the bend.
        double wn = prof.LeanRate;
        p.LeanVel += ((want - p.Lean) * wn * wn - 2 * 0.95 * wn * p.LeanVel) * dt;
        p.Lean += p.LeanVel * dt;
        if (w < 1)
        {
            // At walking pace the rider balances and steers with the handlebars.
            double idle = Math.Atan(p.U * Math.Abs(p.U) * Math.Tan(p.BarSteer) / (Gravity * prof.Wheelbase));
            p.Lean += (idle - p.Lean) * (1 - w) * Math.Min(1, dt * 6); p.LeanVel *= 1 - (1 - w) * Math.Min(1, dt * 6);
        }
        double lean = Math.Atan(Gravity * prof.Wheelbase * Math.Tan(p.Lean) / Math.Max(v2, 4));
        p.Steer = p.BarSteer * (1 - w) + lean * w;
    }

    /// <summary>The brakes themselves: the delay of air brakes, the pressure in the tanks, heat and fading, and the retarder.</summary>
    private static void UpdateBrakes(PlayerCar p, double dt, InputKeys keys)
    {
        var prof = p.Profile;
        double was = p.BrakeForce;
        p.BrakeForce += (p.BrakePedal - p.BrakeForce) * (1 - Math.Exp(-dt / prof.BrakeLag));
        if (prof.AirBrakes)
        {
            // Every application spends air; the engine's compressor refills the tanks.
            if (p.BrakeForce > was) p.Air -= (p.BrakeForce - was) * 0.75;
            if (!p.Stalled) p.Air += 0.16 * (p.Rpm / prof.RedlineRpm + 0.3) * dt;
            p.Air = MathUtil.Clamp(p.Air, 2, 8.5);
        }
        p.Retarder = prof.Retarder && keys.HasFlag(InputKeys.Retarder) && p.U > 1.5 && p.Throttle < 0.05 && !p.Stalled;
        double power = Math.Max(0, p.BrakeForce * prof.BrakeFactor * Gravity * (1 - p.BrakeFade)) * Math.Abs(p.U);   // W per kg
        p.BrakeTemp += power / prof.BrakeHeat * dt - (p.BrakeTemp - 25) / 170 * dt;
        p.BrakeTemp = Math.Min(p.BrakeTemp, 800);
    }

    // ------------------------------------------------------------------ the machine

    private static double TorqueCurve(CarModelProfile prof, double rpm)
    {
        double x = rpm / prof.RedlineRpm;
        if (x > 1) return 0;   // limiter
        double d = (x - prof.TorqueAt) / Math.Max(prof.TorqueAt, 1 - prof.TorqueAt);
        return prof.Torque * (1 - 0.5 * d * d);
    }

    /// <summary>The engine's pull at the wheels (N, along the body): negative when it holds the vehicle back.</summary>
    private static double EngineForce(PlayerCar p, double h)
    {
        var prof = p.Profile;
        double u = p.U, damage = 1 - 0.55 * p.Damage.Front;   // a crumpled front (radiator, engine mounts) costs power
        if (p.Disabled || p.EngineFailed) return 0;
        // A motorcycle has no reverse: the rider walks it back.
        if (p.Gear < 0 && (prof.TwoWheeler || p.Transmission != Transmission.Clutch))
            return u > -prof.ReverseTop ? -p.Throttle * p.Mass * (prof.TwoWheeler ? 1.0 : prof.Heavy ? 1.4 : 2.2) * (1 - Math.Max(0, -u) / prof.ReverseTop * 0.6) : 0;
        if (prof.Cvt)
            return p.Throttle > 0.02 ? p.Throttle * Math.Min(p.Mass * 2.6, prof.Power * 0.85 / Math.Max(Math.Abs(u), 1)) * damage : -0.25 * p.Mass * MathUtil.Clamp(u / 8, 0, 1);
        if (p.Transmission == Transmission.Clutch) return ClutchForce(p, h, damage);
        if (p.Gear == 0 || p.ShiftTimer > 0) return 0;
        double ratio = prof.RedlineRpm * Math.PI / 30 / prof.Gears[p.Gear - 1];
        if (p.Throttle > 0.02)
            // In too high a gear the engine has to be pulled up from below its idle speed: it labours.
            return p.Throttle * TorqueCurve(prof, Math.Max(p.Rpm, prof.IdleRpm)) * ratio * 0.9 * damage;
        double wheel = RpmIn(prof, p.Gear, u) / prof.RedlineRpm;
        return -Math.Sign(u) * prof.Torque * ratio * 0.2 * wheel * MathUtil.Clamp((Math.Abs(u) - 1) / 2, 0, 1);   // engine braking
    }

    /// <summary>
    /// Engine and gearbox joined by a clutch that can slip: the engine has its own inertia and idle governor, the plates
    /// carry only so much torque as the pedal comes up, and an engine dragged far below its idle speed stalls.
    /// </summary>
    private static double ClutchForce(PlayerCar p, double h, double damage)
    {
        var prof = p.Profile;
        const double toRad = Math.PI / 30;
        double inertia = prof.Torque * (prof.TwoWheeler ? 0.0011 : 0.0014) * (6000 / prof.RedlineRpm);   // flywheel: heavier on slow diesels
        double engine = 0;
        if (!p.Stalled)
        {
            engine = p.Throttle * TorqueCurve(prof, p.Rpm) * damage;
            if (p.Rpm < prof.IdleRpm) engine += prof.Torque * 0.45 * MathUtil.Clamp((prof.IdleRpm - p.Rpm) / (prof.IdleRpm * 0.25), 0, 1);
            if (p.Rpm > prof.RedlineRpm) engine = -prof.Torque * 0.3;
        }
        engine -= prof.Torque * (0.03 + 0.16 * p.Rpm / prof.RedlineRpm);

        double plates = 0, force = 0;
        double bite = p.Gear == 0 ? 0 : Math.Pow(1 - p.ClutchPedal, 2);
        if (bite > 0.001)
        {
            double top = p.Gear < 0 ? -prof.ReverseTop * 1.3 : prof.Gears[p.Gear - 1];
            double ratio = prof.RedlineRpm * toRad / top, shaft = p.U * ratio;
            // The plates pull the two speeds together, stiffly enough to lock but no more than they can carry.
            double limit = prof.Torque * 1.7 * bite;
            plates = MathUtil.Clamp((p.Rpm * toRad - shaft) * inertia / Math.Max(h * 4, 0.02), -limit, limit);
            force = plates * ratio * 0.9;
        }
        p.Rpm = Math.Max(0, p.Rpm + (engine - plates) / inertia * h / toRad);
        if (!p.Stalled && p.Rpm < prof.IdleRpm * 0.52) p.Stalled = true;
        else if (p.Stalled && p.Rpm > prof.IdleRpm * 0.95) p.Stalled = false;   // bump-started by the wheels
        return force;
    }

    /// <summary>
    /// One step of the vehicle: a single-track (bicycle) model with tyre slip and a friction limit per axle at speed,
    /// blended into pure rolling geometry at walking pace, where slip angles are meaningless.
    /// Returns how hard the tyres are sliding (0..1).
    /// </summary>
    private double StepCar(PlayerCar p, double h, bool hand)
    {
        const double g = Gravity;
        var prof = p.Profile;
        double muF = _muF, muR = _muR;
        double m = p.Mass, a = p.CgToFront, b = p.CgToRear, L = p.Wheelbase;
        double u = p.U, v = p.V, r = p.R, delta = p.Steer;
        int dirU = Math.Sign(u);

        // Normal loads, with weight shifting forward under braking and back under power.
        double ax = MathUtil.Clamp(p.LongAcc, -12, 12);
        double fzF = Math.Clamp(m * (g * b - ax * p.CgHeight) / L, 0.08 * m * g, 0.92 * m * g), fzR = m * g - fzF;

        double slide = 0;
        // ---- engine: what the driven wheels can put down
        double pull = EngineForce(p, h), drive = 0, engineDrag = 0;
        if (pull * (p.Gear < 0 ? -1 : 1) > 0)
        {
            drive = pull;
            // A motorcycle's front wheel lifts before its rear tyre lets go: the rider (or the electronics) eases off.
            if (prof.TwoWheeler) drive = Math.Min(drive, 0.92 * m * g * b / p.CgHeight);
        }
        else engineDrag = Math.Abs(pull);
        double driveF = drive * prof.DriveFront, driveR = drive - driveF;
        bool Spin(ref double f, double cap)
        {
            if (Math.Abs(f) <= cap) return false;
            f = Math.Sign(f) * cap * (prof.Esc ? 0.92 : 0.8);
            return true;
        }
        // Traction control leaves the tyres the grip they are using to hold the bend.
        double Spare(double mu) => prof.Esc ? Math.Sqrt(Math.Max(0.06, 1 - Math.Pow(u * r / (mu * g), 2))) : 1;
        if (Spin(ref driveF, muF * fzF * Spare(muF)) | Spin(ref driveR, muR * fzR * Spare(muR)))
        {
            if (prof.Esc) p.EscActive = true;                // traction control
            slide = prof.Esc ? 0.25 : 0.55;
        }
        drive = driveF + driveR;

        // ---- brakes: what is asked for, shared between the axles, then what the tyres can hold
        double full = 0.96 * prof.BrakeFactor * m * g * (1 - p.BrakeFade);
        if (prof.AirBrakes) full *= MathUtil.Clamp((p.Air - 2) / 3, 0.25, 1);
        double front = prof.FrontBrake, brakeF, brakeR;
        if (prof.TwoWheeler)
        {
            // Lever and pedal; without ABS (a scooter) the lever works both wheels.
            brakeF = p.BrakeForce * full * front;
            brakeR = full * (1 - front) * Math.Max(p.RearBrake, p.BrakeForce * (prof.Abs ? 0.35 : 1));
        }
        else
        {
            double total = p.BrakeForce * full;
            brakeR = total * (1 - front);
            // The load sensor sends to the front what the lightened rear axle cannot use.
            if (prof.Abs) brakeR = Math.Min(brakeR, 0.95 * muR * fzR);
            brakeF = total - brakeR;
        }
        double capBF = muF * fzF, capBR = muR * fzR, lockF = 1, lockR = 1;
        bool moving = Math.Abs(u) > 1.5;
        if (brakeF > capBF) { brakeF = capBF * (prof.Abs ? 0.95 : 0.8); if (prof.Abs) p.AbsActive |= moving; else lockF = 0.3; if (moving) slide = Math.Max(slide, prof.Abs ? 0.3 : 0.85); }
        if (brakeR > capBR) { brakeR = capBR * (prof.Abs ? 0.95 : 0.8); if (prof.Abs) p.AbsActive |= moving; else lockR = 0.4; if (moving) slide = Math.Max(slide, prof.Abs ? 0.3 : 0.6); }
        // Retarder and engine braking work on the driven wheels only: on ice-like surfaces they too can lock them.
        double hold = engineDrag + (p.Retarder ? m * Math.Min(1.0, u * 0.1) : 0);
        brakeF += Math.Min(hold * prof.DriveFront, 0.8 * capBF); brakeR += Math.Min(hold * (1 - prof.DriveFront), 0.8 * capBR);
        double rearMu = muR;
        if (hand && Math.Abs(u) > 0.3) { brakeR = Math.Max(brakeR, 0.75 * muR * fzR); rearMu = 0.55 * muR; slide = Math.Max(slide, u > 4 ? 0.5 : 0); }

        double resist = (prof.Heavy ? 0.008 : 0.012) * m * g + prof.Drag * u * u + _roadDrag * m;
        double gravity = -m * g * PlayerGrade;
        double brakes = brakeF + brakeR;

        // Hold: standing still, the brakes (or the driver's foot) keep the vehicle there unless the engine overcomes them.
        double static_ = p.BrakePedal * full + p.RearBrake * full * 0.3 + (hand ? 0.5 * m * g : 0);
        if (Math.Abs(u) < 0.25 && (Math.Abs(drive) < 1 || Math.Abs(drive + gravity) < static_))
        {
            p.U = 0; p.V *= 0.8; p.R *= 0.8;
            if (Math.Abs(p.V) < 0.05) p.V = 0;
            if (Math.Abs(p.R) < 0.02) p.R = 0;
            p.Angle = MathUtil.WrapAngle(p.Angle + p.R * h);
            p.Pos += p.Heading.Right * (p.V * h);
            return 0;
        }

        // On its side, a motorcycle slides on metal and plastic until it stops.
        if (p.Fallen) { drive = driveF = driveR = 0; brakeF = brakeR = 0; brakes = 0.45 * m * g; delta = 0; rearMu = muR = muF = 0.2; slide = 1; }

        double fyF = 0, fyR = 0, yaw = 0;
        double wDyn = u > 0 ? MathUtil.Clamp((u - 3) / 4, 0, 1) : 0;
        if (wDyn > 0)
        {
            double alphaF = delta - Math.Atan2(v + a * r, u);
            double alphaR = -Math.Atan2(v - b * r, u);
            // Friction circle: braking or driving hard leaves less grip for cornering; a locked wheel hardly steers at all.
            double capF = Math.Sqrt(Math.Max(0, Math.Pow(muF * fzF, 2) - Math.Pow(driveF - brakeF, 2)));
            double capR = Math.Sqrt(Math.Max(0, Math.Pow(rearMu * fzR, 2) - Math.Pow(driveR - brakeR, 2)));
            capF = Math.Max(capF, 0.15 * muF * fzF) * lockF; capR = Math.Max(capR, 0.1 * muR * fzR) * lockR;
            // Tyres are stiffer the more weight they carry; the rear a little stiffer still, so that the vehicle runs straight.
            double stiff = 124000 * p.HandlingFactor / L;   // N/rad, both axles together
            fyF = capF * Math.Tanh(stiff * b * alphaF / capF);
            fyR = capR * Math.Tanh(stiff * a * 1.1 * alphaR / capR);
            double side = Math.Max(Math.Abs(fyF) / capF, Math.Abs(fyR) / capR);
            slide = Math.Max(slide, MathUtil.Clamp((side - 0.75) * 4, 0, 1) * wDyn);
            // Stability control brakes single wheels when the vehicle turns faster than the steering asks (or the grip allows).
            if (prof.Esc && !prof.TwoWheeler && !hand && u > 6)
            {
                double most = 0.95 * Math.Min(muF, muR) * g / u;
                double asked = MathUtil.Clamp(u * Math.Tan(delta) / L, -most, most);
                if (Math.Abs(r) > Math.Abs(asked) + 0.07 || r * asked < -0.02)
                {
                    yaw = MathUtil.Clamp((asked - r) * 5, -1.8, 1.8);
                    brakes += 0.05 * m * g; p.EscActive = true;
                }
            }
        }

        double fx = drive - (brakes + resist) * dirU + gravity;
        double cos = Math.Cos(delta), sin = Math.Sin(delta);
        double uNew = u + ((fx - fyF * sin) / m + v * r) * h;
        // Brakes and resistance only ever stop the vehicle; they never push it backwards.
        if (dirU != 0 && Math.Sign(uNew) != dirU && Math.Abs(drive + gravity) < brakes + resist) uNew = 0;

        // Rolling geometry: the yaw rate settles on what the steering asks for, and any sideways slip of the
        // rear axle (left by a knock) dies away; neither feeds the other.
        double rKin = uNew * Math.Tan(delta) / L;
        double decay = Math.Exp(-h * 10);
        double rLow = rKin + (r - rKin) * decay;
        double vLow = (v - r * b) * decay + rLow * b;
        if (wDyn > 0)
        {
            double dv = (fyF * cos + fyR) / m - u * r;
            double dr = (a * fyF * cos - b * fyR) / p.Inertia + yaw;
            double vDyn = v + dv * h, rDyn = r + dr * h;
            p.R = rLow + (rDyn - rLow) * wDyn;
            p.V = vLow + (vDyn - vLow) * wDyn;
        }
        else { p.R = rLow; p.V = vLow; }
        // A last guard: nothing a vehicle does on the road spins it faster than this.
        p.R = MathUtil.Clamp(p.R, -4, 4);
        p.V = MathUtil.Clamp(p.V, -15, 15);
        p.U = uNew;
        p.Angle = MathUtil.WrapAngle(p.Angle + p.R * h);
        var hd = p.Heading;
        p.Pos += hd * (p.U * h) + hd.Right * (p.V * h);
        return slide;
    }

    // ------------------------------------------------------------------ what goes wrong

    /// <summary>A two-wheeler whose tyres go on sliding while it leans ends up on its side.</summary>
    private void UpdateBalance(PlayerCar p, double dt, double slip)
    {
        if (p.Fallen)
        {
            p.Lean += (Math.Sign(p.Lean) * 1.3 - p.Lean) * Math.Min(1, dt * 7);
            p.R *= Math.Exp(-dt * 3); p.V *= Math.Exp(-dt * 2);
            if (Math.Abs(p.U) < 0.3) p.FallenTimer -= dt;      // picked up once it has stopped
            if (!p.Fallen) { p.Lean = p.LeanVel = p.BarSteer = 0; if (p.Transmission == Transmission.Automatic) p.Gear = 1; }
            return;
        }
        bool falling = p.U > 5 && slip > 0.92 && Math.Abs(p.Lean) > 0.28;
        bool tucked = p.U > 5 && slip > 0.8 && !p.Profile.Abs && p.BrakePedal > 0.8 && Math.Abs(p.Lean) > 0.12;   // front wheel locked in a bend
        _slideTime = falling || tucked ? _slideTime + dt : Math.Max(0, _slideTime - dt * 2);
        if (_slideTime < 0.45) return;
        DropBike();
        string why = p.Sand > 0.25 ? "The tyres slid on loose sand." : p.Water > 0.25 ? "The tyres lost the road on standing water."
            : Wetness > 0.3 ? "A wet road holds about a third less." : "The bend was taken faster than the tyres could hold.";
        Fault("bike-fall", Severity.Eliminatory, "Fell off the motorcycle",
            why + " Slow down before the bend, lean gently and stay off the front brake while leaning.", "speed", 5);
    }

    private void DropBike()
    {
        if (Player.Fallen) return;
        Player.FallenTimer = 2.5; _slideTime = 0;
        if (Player.Lean == 0) Player.Lean = 0.01;
    }

    /// <summary>The instructor explains, once each, what a warning light or a silent engine means.</summary>
    private void NoteMachine(PlayerCar p, double dt)
    {
        void Note(ref bool done, string code, string title, string detail)
        {
            if (done) return;
            done = true;
            AddEvent(new DriveEvent(Time, Severity.Info, code, title, detail, "basics"));
        }
        _neutralRev = p.Gear == 0 && p.Throttle > 0.3 ? _neutralRev + dt : 0;
        if (_neutralRev > 1)
            Note(ref _neutralNoted, "neutral", "You are in neutral", p.Transmission == Transmission.Clutch
                ? "Press the clutch (X), change up into first (R), then let the clutch up slowly while you accelerate gently."
                : "Change up into first gear (R) to move off. Change down with V.");
        if (p.Stalled && !p.EngineFailed)
            Note(ref _stallNoted, "stalled", "The engine has stalled",
                "Press the clutch (X) and accelerate to restart it. Let the clutch up more slowly, with a little more throttle.");
        else _stallNoted &= p.Rpm < p.Profile.IdleRpm * 2;
        if (p.Profile.AirBrakes && p.Air < 5)
            Note(ref _airNoted, "air-low", "Low brake air pressure",
                "Pumping the pedal empties the air tanks and the brakes weaken. Press once and hold; use the retarder (G) and let the pressure build up again.");
        if (p.BrakeFade > 0.1)
            Note(ref _fadeNoted, "brake-fade", "The brakes are overheating",
                p.Profile.Retarder ? "Hot brakes fade. Go down a long hill in a low gear, on the retarder (G), and keep the wheel brakes for stopping."
                    : "Hot brakes fade. Go down a long hill in a low gear and let the engine hold the vehicle back.");
    }
}
