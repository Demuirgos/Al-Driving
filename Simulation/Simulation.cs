namespace ElDriving.Sim;

public sealed class DriveConfig
{
    public int Seed { get; set; } = Environment.TickCount & 0xFFFF;
    public CarModel CarModel { get; set; } = CarModel.Sedan;
    /// <summary>Lesson ids whose rules the hidden scenarios should test.</summary>
    public HashSet<string> Lessons { get; set; } = new();
    /// <summary>On top of the city's own rhythm (busy and quiet places and hours): 0 quieter, 1 as it is, 2 busier.</summary>
    public int Traffic { get; set; } = 1;
    public bool LiveFeedback { get; set; } = true;
    /// <summary>Grand tour: town, motorway, countryside and mountain pass before the destination. Otherwise a trip in town.</summary>
    public bool Tour { get; set; } = true;
    /// <summary>0 morning rush hour, 1 midday, 2 evening rush hour, 3 quiet Sunday morning, 4 night, 5 any time (from the seed).</summary>
    public int TimeOfDay { get; set; } = 0;
    /// <summary>Day of the week: 0 from the seed, 1 Monday … 7 Sunday.</summary>
    public int Day { get; set; }
    /// <summary>Season: 0 from the seed, 1 winter, 2 spring, 3 summer, 4 autumn.</summary>
    public int Season { get; set; }
    /// <summary>The clock runs (24 times faster than real time): dusk falls, night comes, then dawn.</summary>
    public bool DayNight { get; set; }
    /// <summary>The trip ends with a parking task: 0 none, 1 a bay in a car park, 2 parallel parking at the kerb, 3 either.</summary>
    public int Parking { get; set; } = 3;
    /// <summary>How other road users behave: 0 disciplined, 1 realistic (some mistakes), 2 chaotic.</summary>
    public int Behaviour { get; set; } = 1;
    /// <summary>Probationary licence (permis probatoire): never above 90 km/h (Décret 2-10-420, art. 16).</summary>
    public bool Probationary { get; set; }
    /// <summary>0 clear, 1 rain, 2 thunderstorm, 3 fog, 4 sand wind (chergui), 5 changing during the drive.</summary>
    public int Weather { get; set; }
    /// <summary>A practice drill (see <see cref="Drills"/>): a short drive about one concept. Overrides most options.</summary>
    public string? Drill { get; set; }
}

/// <summary>What the player is doing relative to the road network.</summary>
public sealed class PlayerNav
{
    public int Edge = -1;          // current edge (if on one)
    public int Toward = -1;        // node the player is driving toward
    public int From = -1;          // node behind
    public int InNode = -1;        // node box the player is inside
    public Vec2 TravelDir;         // unit direction of travel along the current edge
    public double DistToBox;       // distance to the box of Toward
    public double S;               // distance from From along the edge
    public double LatOwn;          // lateral offset from centreline, positive = own (right) side
    public Surface Surface;
    // set when entering a node
    public Vec2 EnteredDir;
    public int EnteredFromEdge = -1;
    public int EnteredFromNode = -1;
}

public sealed partial class Simulation
{
    public City City { get; }
    public DriveConfig Config { get; }
    public double Time { get; private set; }
    public PlayerCar Player { get; } = new();
    public PlayerNav Nav { get; } = new();
    public List<Vehicle> Vehicles { get; } = new();
    public List<Pedestrian> Pedestrians { get; } = new();
    public List<DriveEvent> Events { get; } = new();
    public List<DriveEvent> NewEvents { get; } = new();

    public int DestEdge { get; private set; }
    public Vec2 DestPoint { get; private set; }
    public List<int> Route { get; private set; } = new();
    public bool Finished { get; private set; }
    public double DistanceDriven { get; private set; }
    public string Instruction { get; private set; } = "";
    public string InstructionIcon { get; private set; } = "straight";
    public double RemainingDistance { get; private set; }
    public int CurrentLimit { get; private set; } = 60;
    public string CurrentStreet { get; private set; } = "";
    public Zone CurrentZone { get; private set; } = Zone.City;
    /// <summary>Places still to pass through before the destination (grand tour).</summary>
    public List<int> Waypoints { get; } = new();
    public int LegsTotal { get; private set; } = 1;
    public double PlayerZ { get; private set; }
    public double PlayerGrade { get; private set; }

    private readonly Random _rng;
    private int _nextId = 1;
    private int _routeKeyEdge = -2, _routeKeyToward = -2;
    private double _signalLeftAt = -99, _signalRightAt = -99;
    private InputKeys _prevKeys;

    public Simulation(DriveConfig config)
    {
        Config = config;
        Player.SetModel(config.CarModel);
        ApplyDrillConfig();
        City = new City(config.Seed);
        _rng = new Random(config.Seed * 7919 + 13);
        InitWeather();
        SetupTrip();
        City.UpdateStreaming(Player.Pos);
        SpawnInitialTraffic();
    }

    // ------------------------------------------------------------------ setup

    /// <summary>Town streets with A in the given node rectangle.</summary>
    private List<Edge> StreetsIn(int i0, int j0, int i1, int j1, Func<Edge, bool> ok)
    {
        var list = new List<Edge>();
        for (int j = j0; j <= j1; j++)
            for (int i = i0; i <= i1; i++)
                for (int dir = 0; dir < 2; dir++)
                    if (City.EdgeExists(i, j, dir) && City.Edges[City.EdgeIdOf(i, j, dir)] is var e && ok(e)) list.Add(e);
        return list;
    }

    private void SetupTrip()
    {
        if (Drill != null) { SetupDrillTrip(); return; }
        // Start on a two-way street in the big city (Dar Lbida, the super-cell at the origin).
        bool Usable(Edge e) => e.Zone == Zone.City && e.OneWay == 0 && !e.School && !e.Boulevard
                               && !City.Nodes[e.A].Roundabout && !City.Nodes[e.B].Roundabout;
        // The tour begins in the north of the city, near the motorway that leaves it eastwards.
        var candidates = StreetsIn(5, 2, 19, Config.Tour ? 7 : 21, Usable);
        var start = candidates[_rng.Next(candidates.Count)];
        var startMid = (City.Nodes[start.A].Pos + City.Nodes[start.B].Pos) * 0.5;
        Edge dest;
        if (Config.Tour)
        {
            // Motorway A1 → the medium city to the east → a country roundabout → the mountain village at the pass
            // → the destination in the market town to the south-west.
            Waypoints.AddRange(new[] { City.NodeId(28, 12), City.NodeId(40, 8), City.NodeId(36, 20), City.NodeId(36, 36) });
            var townStreets = StreetsIn(9, 33, 15, 39, e => e.Zone == Zone.City && !City.Nodes[e.A].Roundabout && !City.Nodes[e.B].Roundabout);
            dest = townStreets[_rng.Next(townStreets.Count)];
        }
        else
        {
            dest = StreetsIn(1, 1, 22, 22, e => e.Id != start.Id && e.Zone == Zone.City && !City.Nodes[e.A].Roundabout && !City.Nodes[e.B].Roundabout)
                .OrderByDescending(e => Math.Min(1400, Vec2.Dist((City.Nodes[e.A].Pos + City.Nodes[e.B].Pos) * 0.5, startMid)) + _rng.NextDouble() * 250)
                .First();
        }

        DestEdge = dest.Id;
        // Destination point: middle of the edge, on the side a legal driver would be.
        var dir = dest.OneWay == -1 ? -dest.Dir : dest.Dir;
        DestPoint = (City.Nodes[dest.A].Pos + City.Nodes[dest.B].Pos) * 0.5 + dir.Right * dest.LaneOffsetFor;

        // The trip ends with a parking task near the destination.
        if (Config.Tour) SetupParking(dest, 9, 33, 15, 39);
        else { var (di, dj) = City.NodeIJ(dest.A); SetupParking(dest, di - 4, dj - 4, di + 4, dj + 4); }

        LegsTotal = Waypoints.Count + 1;

        // Player in the A->B lane, a little after A.
        var a = City.Nodes[start.A];
        Player.Pos = a.Pos + start.Dir * (a.Box + 12) + start.Dir.Right * start.LaneOffsetFor;
        Player.Angle = start.Dir.Angle;
        Player.Speed = 0;
        UpdateNav(initial: true);
    }

    /// <summary>Name of the next stage of the trip, for the guidance panel.</summary>
    public string LegName => Waypoints.Count == 0 ? "Destination" : LegLabel(Waypoints[0]);

    private string LegLabel(int node)
    {
        var n = City.Nodes[node];
        if (n.Zone == Zone.Motorway) return "Motorway";
        if (n.Roundabout && n.Zone != Zone.City) return "Country roundabout";
        if (n.Roundabout && Drill != null) return "Roundabout";
        string name = City.SettlementName(n.I, n.J);
        return n.Settlement switch
        {
            Settlement.Village => City.RegionMountain(City.FloorDiv(n.I, City.RS), City.FloorDiv(n.J, City.RS)) ? $"Mountain village of {name}" : $"Village of {name}",
            Settlement.Town => $"Town of {name}",
            Settlement.Medium => $"{name} city centre",
            Settlement.Big => $"{name} downtown",
            _ => n.Zone == Zone.Mountain ? "Mountain road" : "Countryside"
        };
    }

    // ------------------------------------------------------------------ tick

    public void Tick(double dt, InputKeys keys)
    {
        if (Finished) return;
        dt = MathUtil.Clamp(dt, 0, 0.05);
        Time += dt;
        NewEvents.Clear();
        UpdateWeather(dt);

        var pressed = keys & ~_prevKeys;
        _prevKeys = keys;
        _horn = keys.HasFlag(InputKeys.Horn);
        if (pressed.HasFlag(InputKeys.SignalLeft)) Player.Signal = Player.Signal == -1 ? 0 : -1;
        if (pressed.HasFlag(InputKeys.SignalRight)) Player.Signal = Player.Signal == 1 ? 0 : 1;
        if (pressed.HasFlag(InputKeys.Seatbelt)) Player.Belt = !Player.Belt;
        if (pressed.HasFlag(InputKeys.Lights)) Player.Lights = !Player.Lights;
        _keys = keys;
        if (Player.Signal == -1) _signalLeftAt = Time;
        if (Player.Signal == 1) _signalRightAt = Time;
        JudgeInputs(keys, dt);

        UpdatePlayer(dt, keys);
        UpdateNav(initial: false);
        City.UpdateStreaming(Player.Pos);

        UpdatePedestrians(dt);
        foreach (var v in Vehicles) UpdateVehicle(v, dt);
        CheckAiCrashes();
        Vehicles.RemoveAll(v => v.Done);
        Pedestrians.RemoveAll(p => p.State == PedState.Done && Vec2.Dist(p.Pos, Player.Pos) > 60);

        Evaluate(dt);
        Direct(dt);
        MaintainTraffic();
        UpdateGuidance();
        if (ParkTask != ParkKind.None) CheckParking(dt); else CheckArrival();
        CheckDrill();
    }

    // ------------------------------------------------------------------ player

    // Gearbox: the speed (m/s) each gear reaches at 5600 rpm, its pulling power (m/s² at full throttle)
    // and the speeds at which a gentle driver changes up (a heavy foot holds the gear longer).
    private static readonly double[] GearTop = { 0, 9.5, 16, 24, 32, 43 };
    private static readonly double[] GearPull = { 0, 3.3, 2.35, 1.6, 1.15, 0.85 };
    private const double ReverseTop = 4.5;

    private void UpdatePlayer(double dt, InputKeys keys)
    {
        var p = Player;
        bool up = keys.HasFlag(InputKeys.Up), down = keys.HasFlag(InputKeys.Down);
        bool hand = keys.HasFlag(InputKeys.Brake);

        PlayerZ = City.HeightAt(p.Pos);
        PlayerGrade = City.GradeAt(p.Pos, p.Heading);

        // Pedals: keys press them progressively, as a foot would (a tap is a light touch, holding is firm).
        // Down while rolling forward (or up while reversing) is the brake; from a standstill it selects the other direction.
        bool wantFwd = up && !down, wantBack = down && !up;
        bool brakeKey = (wantBack && p.U > 0.3) || (wantFwd && p.U < -0.3);
        bool driveKey = (wantFwd && p.U >= -0.3) || (wantBack && p.U <= 0.3);
        if (driveKey)
        {
            int dir = wantFwd ? 1 : -1;
            if (dir < 0 && p.Gear > 0 && Math.Abs(p.U) < 0.3) { p.Gear = -1; p.Throttle = 0; }
            if (dir > 0 && p.Gear < 0 && Math.Abs(p.U) < 0.3) { p.Gear = 1; p.Throttle = 0; }
            p.Throttle = Math.Min(1, p.Throttle + 1.6 * dt);
        }
        else p.Throttle = Math.Max(0, p.Throttle - 4.5 * dt);
        if (brakeKey) p.BrakePedal = Math.Max(0.3, Math.Min(1, p.BrakePedal + 1.8 * dt));
        else p.BrakePedal = Math.Max(0, p.BrakePedal - 6 * dt);
        p.Braking = p.BrakePedal > 0.05 || hand;

        // Steering: full lock shrinks with speed so a tap at motorway speed is a lane change, not a spin.
        int steerInput = (keys.HasFlag(InputKeys.Left) ? -1 : 0) + (keys.HasFlag(InputKeys.Right) ? 1 : 0);
        double spd = Math.Abs(p.U), v2 = p.U * p.U;
        double maxSteer = Math.Min(0.6 / (1 + spd / 14), Math.Atan(8.5 * p.Wheelbase / Math.Max(v2, 0.01)));
        double target = steerInput * maxSteer;
        double rate = (steerInput == 0 ? 3.2 : 2.0) / (1 + spd / 15);
        // A knocked wheel pulls the car to the side that was hit.
        target += MathUtil.Clamp((p.Damage.Right - p.Damage.Left) * 0.035 * Math.Min(1, p.Damage.Front + 0.4), -0.04, 0.04) * Math.Min(1, spd / 5);
        p.Steer += MathUtil.Clamp(target - p.Steer, -rate * dt, rate * dt);

        var old = (p.Pos, p.Angle, p.U, p.V, p.R);
        double u0 = p.U, v0 = p.V;

        // Integrate in short steps: the tyre forces are stiff at low speed.
        int n = Math.Max(1, (int)Math.Ceiling(dt / 0.008));
        double h = dt / n;
        double slip = 0;
        for (int k = 0; k < n; k++) slip = Math.Max(slip, StepCar(p, h, hand));
        // A gust of side wind nudges the car across its lane at speed (open roads; see UpdateWeather).
        if (p.U > 8 && GustAcc != 0) p.V += GustAcc * dt * MathUtil.Clamp((p.U - 8) / 14, 0, 1);
        p.Slip += (slip - p.Slip) * Math.Min(1, dt * 8);

        // Gearbox (for the engine note and the pull available).
        UpdateGearbox(p, dt);

        p.LongAcc = (p.U - u0) / Math.Max(dt, 1e-4) - p.V * p.R;
        p.LatAcc = p.U * p.R + (p.V - v0) / Math.Max(dt, 1e-4);
        DistanceDriven += Vec2.Dist(old.Pos, p.Pos);

        ResolveWorldCollisions(old);
    }

    /// <summary>
    /// One step of the car: a single-track (bicycle) model with tyre slip and a friction limit at speed,
    /// blended into pure rolling geometry at walking pace, where slip angles are meaningless.
    /// Returns how hard the tyres are sliding (0..1).
    /// </summary>
    private double StepCar(PlayerCar p, double h, bool hand)
    {
        const double g = 9.81, cornering = 62000;   // N/rad per axle
        double mu = GripAt(Math.Abs(p.U));                    // 1 on dry asphalt; less when wet, sandy or flooded
        double m = p.Mass, a = p.CgToFront, b = p.CgToRear, L = p.Wheelbase;
        double u = p.U, v = p.V, r = p.R, delta = p.Steer;
        int dirU = Math.Sign(u);

        // Longitudinal forces along the body.
        double drive = 0;
        if (p.ShiftTimer <= 0 && p.Throttle > 0 && !p.Disabled)
        {
            if (p.Gear < 0) drive = u > -ReverseTop ? -p.Throttle * m * 2.4 * (1 - Math.Max(0, -u) / ReverseTop * 0.6) : 0;
            else
            {
                double rpmFrac = p.Rpm / 6000;
                double torque = rpmFrac < 0.95 ? 0.72 + 0.28 * Math.Sin(Math.PI * Math.Min(1, rpmFrac / 0.85)) : 0;   // limiter at 5700
                // A crumpled front (radiator, engine mounts) costs power.
                drive = p.Throttle * m * GearPull[Math.Clamp(p.Gear, 1, 5)] * torque * p.PowerFactor * (1 - 0.55 * p.Damage.Front);
            }
        }
        double resist = 0.012 * m * g + 0.40 * u * u;                                       // rolling + air
        if (p.Gear > 0 && p.Throttle < 0.05 && u > 1) resist += m * (0.12 + 0.4 * (p.Rpm - 850) / 5000); // engine braking
        double brake = p.BrakePedal * 0.96 * mu * m * g;
        double gravity = -m * g * PlayerGrade;

        // Hold: at a standstill with no throttle the brakes (or the driver's foot) keep the car still.
        if (Math.Abs(u) < 0.25 && Math.Abs(drive) < 1 && (p.BrakePedal > 0 || hand || Math.Abs(v) < 0.3))
        {
            p.U = 0; p.V *= 0.8; p.R *= 0.8;
            if (Math.Abs(p.V) < 0.05) p.V = 0;
            if (Math.Abs(p.R) < 0.02) p.R = 0;
            p.Angle = MathUtil.WrapAngle(p.Angle + p.R * h);
            p.Pos += p.Heading.Right * (p.V * h);
            return 0;
        }

        // Normal loads, with weight shifting forward under braking.
        double ax = p.LongAcc;
        double fzF = m * (g * b - ax * p.CgHeight) / L, fzR = m * g - fzF;
        fzF = Math.Max(fzF, 0.2 * m * g); fzR = Math.Max(fzR, 0.2 * m * g);

        double fxF = 0, fxR = 0;
        // Front-wheel drive; brakes split 65/35; the handbrake locks the rear wheels.
        fxF += drive;
        double resistF = (brake * 0.65 + resist * 0.5) * dirU, resistR = (brake * 0.35 + resist * 0.5) * dirU;
        double rearMu = mu;
        if (hand && Math.Abs(u) > 0.3) { resistR = Math.Max(Math.Abs(resistR), 0.75 * mu * fzR) * dirU; rearMu = 0.55 * mu; }

        double fyF = 0, fyR = 0, slide = 0;
        double wDyn = u > 0 ? MathUtil.Clamp((u - 3) / 4, 0, 1) : 0;
        if (wDyn > 0)
        {
            double alphaF = delta - Math.Atan2(v + a * r, u);
            double alphaR = -Math.Atan2(v - b * r, u);
            // Friction circle: braking or driving hard leaves less grip for cornering.
            double capF = Math.Sqrt(Math.Max(0, Math.Pow(mu * fzF, 2) - Math.Pow(fxF - resistF, 2)));
            double capR = Math.Sqrt(Math.Max(0, Math.Pow(rearMu * fzR, 2) - Math.Pow(resistR, 2)));
            capF = Math.Max(capF, 0.15 * mu * fzF); capR = Math.Max(capR, 0.1 * mu * fzR);
            fyF = capF * Math.Tanh(cornering * p.HandlingFactor * alphaF / capF);
            fyR = capR * Math.Tanh(cornering * p.HandlingFactor * alphaR / capR);
            slide = Math.Max(Math.Abs(fyF) / capF, Math.Abs(fyR) / capR);
            slide = MathUtil.Clamp((slide - 0.75) * 4, 0, 1) * wDyn;
        }

        double fx = fxF - resistF - resistR + gravity;
        double cos = Math.Cos(delta), sin = Math.Sin(delta);
        double du = (fx - fyF * sin) / m + v * r;
        // Brakes and resistance only ever stop the car; they never push it backwards.
        double uNew = u + du * h;
        if (dirU != 0 && Math.Sign(uNew) != dirU && Math.Abs(drive) < 1 && Math.Abs(gravity) < (brake + resist) ) uNew = 0;

        // Rolling geometry: the yaw rate settles on what the steering asks for, and any sideways slip of the
        // rear axle (left by a knock) dies away; neither feeds the other.
        double rKin = uNew * Math.Tan(delta) / L;
        double decay = Math.Exp(-h * 10);
        double rLow = rKin + (r - rKin) * decay;
        double vLow = (v - r * b) * decay + rLow * b;
        if (wDyn > 0)
        {
            double dv = (fyF * cos + fyR) / m - u * r;
            double dr = (a * fyF * cos - b * fyR) / p.Inertia;
            double vDyn = v + dv * h, rDyn = r + dr * h;
            p.R = rLow + (rDyn - rLow) * wDyn;
            p.V = vLow + (vDyn - vLow) * wDyn;
        }
        else { p.R = rLow; p.V = vLow; }
        // A last guard: nothing a car does on the road spins it faster than this.
        p.R = MathUtil.Clamp(p.R, -4, 4);
        p.V = MathUtil.Clamp(p.V, -15, 15);
        p.U = uNew;
        p.Angle = MathUtil.WrapAngle(p.Angle + p.R * h);
        var hd = p.Heading;
        p.Pos += hd * (p.U * h) + hd.Right * (p.V * h);
        return slide;
    }

    private static void UpdateGearbox(PlayerCar p, double dt)
    {
        if (p.ShiftTimer > 0) p.ShiftTimer -= dt;
        double u = Math.Abs(p.U);
        if (p.Gear < 0)
        {
            p.Rpm += (Math.Max(850 + p.Throttle * 700, 850 + u / ReverseTop * 3500) - p.Rpm) * Math.Min(1, dt * 6);
            return;
        }
        double rpmAt(int gear) => 850 + u / GearTop[gear] * 4750;
        double upAt = 2500 + 2300 * p.Throttle;
        if (p.Gear < 5 && rpmAt(p.Gear) > upAt && rpmAt(p.Gear + 1) > 1300) { p.Gear++; p.ShiftTimer = 0.3; }
        else if (p.Gear > 1 && (rpmAt(p.Gear) < 1250 || (p.Throttle > 0.9 && rpmAt(p.Gear - 1) < 3800 && rpmAt(p.Gear) < 2000)))
        { p.Gear--; p.ShiftTimer = 0.25; }
        // Clutch slipping off the line: the revs rise with the throttle until the car catches up.
        double target = Math.Max(rpmAt(p.Gear), p.Gear == 1 && u < 4 ? 850 + p.Throttle * 1400 : 0);
        if (p.ShiftTimer > 0) target = p.Rpm * 0.9;
        p.Rpm += (Math.Min(6000, target) - p.Rpm) * Math.Min(1, dt * 8);
    }

    // ------------------------------------------------------------------ collisions

    private static Vec2 Perp(Vec2 v) => v.Right;

    /// <summary>
    /// A contact impulse on the player's car at world point <paramref name="pt"/> along normal <paramref name="nrm"/>
    /// (pointing out of what it hit). The other body moves at <paramref name="otherVel"/> with inverse mass
    /// <paramref name="invMo"/> (0 for walls and parked cars). Returns the impulse and the relative speed at the contact.
    /// </summary>
    private (Vec2 impulse, double relSpeed) ApplyContact(Vec2 pt, Vec2 nrm, Vec2 otherVel, double invMo, double restitution, double friction)
    {
        var p = Player;
        double invM = 1 / Player.Mass, invI = 1 / Player.Inertia;
        var hd = p.Heading;
        var vel = hd * p.U + hd.Right * p.V;
        var rp = pt - p.Pos;
        var vrel = vel + Perp(rp) * p.R - otherVel;
        double vn = Vec2.Dot(vrel, nrm);
        if (vn >= 0) return (Vec2.Zero, vrel.Length);
        double rn = Vec2.Cross(rp, nrm);
        double j = -(1 + restitution) * vn / (invM + rn * rn * invI + invMo);
        var impulse = nrm * j;
        var tan = vrel - nrm * vn;
        double tl = tan.Length;
        if (tl > 1e-4)
        {
            tan *= 1 / tl;
            double rt = Vec2.Cross(rp, tan);
            double jt = Math.Max(-friction * j, -tl / (invM + rt * rt * invI + invMo));
            impulse += tan * jt;
        }
        vel += impulse * invM;
        p.R += Vec2.Cross(rp, impulse) * invI;
        p.U = Vec2.Dot(vel, hd);
        p.V = Vec2.Dot(vel, hd.Right);
        return (impulse, vrel.Length);
    }

    /// <summary>Walls, kerbs of islands, rocks, parked cars and moving traffic: the car is pushed out and slides or bounces off.</summary>
    private void ResolveWorldCollisions((Vec2 Pos, double Angle, double U, double V, double R) old)
    {
        var p = Player;

        // Buildings and other solid ground: probe points round the body.
        bool faulted = false;
        for (int iter = 0; iter < 4; iter++)
        {
            var hd = p.Heading; var rt = hd.Right;
            Vec2 hitPt = default; Location? hitLoc = null; double best = -1;
            foreach (var (fx, fy) in BodyProbes)
            {
                var pt = p.Pos + hd * (fx * p.Length / 2) + rt * (fy * p.Width / 2);
                var cl = City.Locate(pt);
                if (cl.Surface != Surface.Building) continue;
                // Prefer the probe that went in deepest (furthest along the direction of travel).
                double score = Vec2.Dot(pt - p.Pos, p.Velocity) + 100;
                if (score > best) { best = score; hitPt = pt; hitLoc = cl; }
            }
            if (hitLoc == null) break;
            var (nrm, depth) = WallNormal(hitPt);
            if (depth < 0)
            {
                // Could not find the way out: put the car back where it was, stopped.
                p.Pos = old.Pos; p.Angle = old.Angle; p.U = p.V = p.R = 0;
                break;
            }
            p.Pos += nrm * (depth + 0.03);
            var (_, rel) = ApplyContact(hitPt, nrm, Vec2.Zero, 0, 0.18, 0.45);
            DamagePlayer(hitPt, rel);
            if (!faulted && rel > 1.6)
            {
                faulted = true;
                var cl = hitLoc.Value;
                var z = City.ZoneAt(hitPt);
                bool island = cl.NodeId >= 0 && City.Nodes[cl.NodeId].Roundabout;
                var (title, detail) = island
                    ? ("Hit the roundabout's central island", "Drive round the ring at a moderate speed, keeping the island on your left.")
                    : cl.Median
                        ? ("Hit the central reservation", "The median separates the two directions: never cross it. Turn at a junction or a roundabout.")
                    : z == Zone.City
                        ? ("Collision with a building", "You hit a wall or building. Control your speed and trajectory, especially when turning.")
                        : z == Zone.Mountain
                            ? ("Left the road on the mountain", "You went off the carriageway into the rocks. Slow down before the bends and keep to your lane.")
                            : ("Left the road", "You ran off the carriageway. Adapt your speed to the road and keep your trajectory under control.");
                Fault("collision-building", Severity.Eliminatory, title, detail, "basics", 3);
            }
        }

        // Parked cars (immovable) and moving traffic (they take part of the blow, then stop with their hazards on).
        foreach (var pc in City.ParkedNear(p.Pos, 7))
        {
            if (Vec2.Dist(pc.Pos, p.Pos) > 6.5) continue;
            var c = BoxContact(p.Pos, p.Heading, p.Length, p.Width, pc.Pos, Vec2.FromAngle(pc.Angle), ParkedCar.Length, ParkedCar.Width);
            if (c == null) continue;
            var (nrm, depth, pt) = c.Value;
            p.Pos += nrm * (depth + 0.02);
            var (_, rel) = ApplyContact(pt, nrm, Vec2.Zero, 0, 0.25, 0.4);
            DamagePlayer(pt, rel);
            if (rel > 0.9)
            {
                if (!ParkedDamage.TryGetValue(pc, out var pd)) ParkedDamage[pc] = pd = new Damage();
                var ph = Vec2.FromAngle(pc.Angle);
                pd.Hit(Vec2.Dot(pt - pc.Pos, ph), Vec2.Dot(pt - pc.Pos, ph.Right), rel, ParkedCar.Length, ParkedCar.Width, Time);
            }
            if (rel > 1.0)
                Fault("collision-parked", Severity.Eliminatory, "Collision with a parked car",
                    "You hit a parked car. Keep enough lateral distance from parked vehicles and watch your trajectory.", "speed", 4);
        }
        foreach (var v in Vehicles)
        {
            if (v.Done || Vec2.Dist(v.Pos, p.Pos) > (v.Length + p.Length) / 2 + 2) continue;
            var c = BoxContact(p.Pos, p.Heading, p.Length, p.Width, v.Pos, v.Heading, v.Length, v.Width);
            if (c == null) continue;
            var (nrm, depth, pt) = c.Value;
            p.Pos += nrm * (depth + 0.02);
            bool fixedObj = IsObstacle(v) || v.Kind == VehicleKind.Parked;
            double mo = fixedObj ? 0 : 1.0 / (v.Heavy ? 9000 : v.Kind == VehicleKind.Scooter ? 220 : 1250);
            var (imp, rel) = ApplyContact(pt, nrm, v.Heading * v.Speed, mo, 0.22, 0.4);
            DamagePlayer(pt, rel);
            v.Damage.Hit(Vec2.Dot(pt - v.Pos, v.Heading), Vec2.Dot(pt - v.Pos, v.Heading.Right), rel, v.Length, v.Width, Time);
            // An erratic driver swerving into a car that was (nearly) stopped: not the learner's fault.
            bool theirFault = (v.Habits & Habit.Erratic) != 0 && v.Erratic != ErraticMode.None && Math.Abs(p.U) < 2;
            if (!fixedObj)
            {
                // The other driver is shoved (losing or gaining speed along their heading), then pulls up.
                v.Speed = Math.Max(0, v.Speed - Vec2.Dot(imp, v.Heading) * mo);
                if (rel > 0.8) { v.StruckTimer = 25 + v.Id % 15; v.Acc = Math.Min(v.Acc, -3); }
            }
            if (rel > 0.8 && theirFault)
                NoteMistake(v, MistakeKind.Crash, -1);
            else if (rel > 0.8)
                Fault($"collision-{v.Id}", Severity.Eliminatory,
                    fixedObj ? "Collision with a stationary vehicle" : "Collision with another vehicle",
                    "Anticipate, keep your distances and adapt your speed. Any collision ends a real driving test.", "speed", 6);
        }
    }

    /// <summary>Parked cars the learner has hit, and their dents.</summary>
    public Dictionary<ParkedCar, Damage> ParkedDamage { get; } = new();
    private bool _disabledNoted;

    private void DamagePlayer(Vec2 pt, double rel)
    {
        var p = Player;
        p.Damage.Hit(Vec2.Dot(pt - p.Pos, p.Heading), Vec2.Dot(pt - p.Pos, p.Heading.Right), rel, p.Length, p.Width, Time);
        if (p.Disabled && !_disabledNoted)
        {
            _disabledNoted = true;
            AddEvent(new DriveEvent(Time, Severity.Info, "disabled", "The car is too damaged to drive on",
                "Switch on the hazard lights, get everyone out behind the barrier and call for help (protect, alert, help).", "emergency"));
        }
    }

    private static readonly (double, double)[] BodyProbes =
    {
        (1, 1), (1, -1), (-1, 1), (-1, -1), (1, 0), (-1, 0), (0.45, 1), (0.45, -1), (-0.45, 1), (-0.45, -1)
    };

    private static readonly Vec2[] ProbeDirs = Enumerable.Range(0, 16).Select(k => Vec2.FromAngle(k * Math.PI / 8)).ToArray();

    /// <summary>The way out of a solid area from <paramref name="pt"/>: the average of the free directions at the shortest distance that has any.</summary>
    private (Vec2 normal, double depth) WallNormal(Vec2 pt)
    {
        foreach (double d in new[] { 0.08, 0.18, 0.32, 0.5, 0.75, 1.05, 1.45, 2.0 })
        {
            Vec2 sum = Vec2.Zero; int free = 0;
            foreach (var dir in ProbeDirs)
                if (City.Locate(pt + dir * d).Surface != Surface.Building) { sum += dir; free++; }
            if (free == 0) continue;
            var nrm = sum.Normalized;
            if (nrm.LengthSq < 0.5) nrm = ProbeDirs.First(dir => City.Locate(pt + dir * d).Surface != Surface.Building);
            return (nrm, d);
        }
        return (Vec2.Zero, -1);
    }

    /// <summary>
    /// Oriented rectangles: null when apart; otherwise the minimum push for the first box (normal, depth)
    /// and a contact point (the corners of each box that lie inside the other, averaged).
    /// </summary>
    private static (Vec2 normal, double depth, Vec2 point)? BoxContact(Vec2 c1, Vec2 h1, double l1, double w1, Vec2 c2, Vec2 h2, double l2, double w2)
    {
        double bestDepth = double.MaxValue; Vec2 bestAxis = default;
        foreach (var axis in new[] { h1, h1.Right, h2, h2.Right })
        {
            double r1 = Math.Abs(Vec2.Dot(h1, axis)) * l1 / 2 + Math.Abs(Vec2.Dot(h1.Right, axis)) * w1 / 2;
            double r2 = Math.Abs(Vec2.Dot(h2, axis)) * l2 / 2 + Math.Abs(Vec2.Dot(h2.Right, axis)) * w2 / 2;
            double d = Vec2.Dot(c1 - c2, axis);
            double overlap = r1 + r2 - Math.Abs(d);
            if (overlap <= 0) return null;
            if (overlap < bestDepth) { bestDepth = overlap; bestAxis = d >= 0 ? axis : -axis; }
        }
        Vec2 sum = Vec2.Zero; int cnt = 0;
        void Corners(Vec2 c, Vec2 h, double l, double w, Vec2 oc, Vec2 oh, double ol, double ow)
        {
            foreach (var (fx, fy) in new[] { (1, 1), (1, -1), (-1, 1), (-1, -1) })
            {
                var q = c + h * (fx * l / 2) + h.Right * (fy * w / 2);
                var rel = q - oc;
                if (Math.Abs(Vec2.Dot(rel, oh)) <= ol / 2 + 0.05 && Math.Abs(Vec2.Dot(rel, oh.Right)) <= ow / 2 + 0.05) { sum += q; cnt++; }
            }
        }
        Corners(c1, h1, l1, w1, c2, h2, l2, w2);
        Corners(c2, h2, l2, w2, c1, h1, l1, w1);
        var pt = cnt > 0 ? sum * (1.0 / cnt) : (c1 + c2) * 0.5;
        return (bestAxis, bestDepth, pt);
    }

    // ------------------------------------------------------------------ navigation

    private void UpdateNav(bool initial)
    {
        var loc = City.Locate(Player.Pos);
        Nav.Surface = loc.Surface;
        var heading = Player.Heading;

        if (loc.Surface == Surface.Road && loc.EdgeId < 0 && loc.NodeId >= 0)
        {
            if (Nav.InNode != loc.NodeId)
            {
                Nav.EnteredDir = Nav.Edge >= 0 ? Nav.TravelDir : heading;
                Nav.EnteredFromEdge = Nav.Edge;
                Nav.EnteredFromNode = Nav.From;
                Nav.InNode = loc.NodeId;
                if (!initial) OnEnterNode(City.Nodes[loc.NodeId]);
            }
            return;
        }

        if (loc.EdgeId >= 0)
        {
            var e = City.Edges[loc.EdgeId];
            int sign = Vec2.Dot(heading, e.Dir) >= 0 ? 1 : -1;
            int toward = sign > 0 ? e.B : e.A;
            int from = e.Other(toward);
            int exitedNode = Nav.InNode;
            Nav.InNode = -1;
            Nav.Edge = e.Id;
            Nav.Toward = toward;
            Nav.From = from;
            Nav.TravelDir = e.Dir * sign;
            Nav.S = sign > 0 ? loc.S : e.Length - loc.S;
            Nav.DistToBox = e.Length - Nav.S - City.Nodes[toward].Box;
            Nav.LatOwn = loc.Lat * sign;
            CurrentLimit = LimitFor(e);
            CurrentStreet = e.Name;
            CurrentZone = e.Zone;
            if (exitedNode >= 0 && !initial) OnExitNode(City.Nodes[exitedNode], e);
            if (e.Id != _routeKeyEdge || toward != _routeKeyToward)
            {
                _routeKeyEdge = e.Id; _routeKeyToward = toward;
                RecomputeRoute();
            }
        }
    }

    private void RecomputeRoute()
    {
        var dest = City.Edges[DestEdge];
        int cur = Nav.Toward, prev = Nav.From;
        var full = new List<int> { cur };
        foreach (var w in Waypoints)
        {
            var leg = City.Route(cur, prev, new[] { w }) ?? City.Route(cur, -1, new[] { w });
            if (leg == null) break;
            for (int k = 1; k < leg.Count; k++) full.Add(leg[k]);
            if (leg.Count >= 2) prev = leg[^2];
            cur = w;
        }
        if (Waypoints.Count > 0)
        {
            var goalsW = new List<int>();
            if (dest.Allows(dest.A) && _destEntry != dest.B) goalsW.Add(dest.A);
            if (dest.Allows(dest.B) && _destEntry != dest.A) goalsW.Add(dest.B);
            var last = City.Route(cur, prev, goalsW) ?? City.Route(cur, -1, goalsW);
            if (last != null) for (int k = 1; k < last.Count; k++) full.Add(last[k]);
            Route = full;
            return;
        }
        if (Nav.Edge == DestEdge)
        {
            double destS = Nav.Toward == dest.B ? dest.Length / 2 : dest.Length / 2;
            if (dest.Allows(Nav.From) && Nav.S < destS + 6 && (_destEntry < 0 || Nav.From == _destEntry)) { Route = new List<int>(); return; }
        }
        var goals = new List<int>();
        if (dest.Allows(dest.A) && _destEntry != dest.B) goals.Add(dest.A);
        if (dest.Allows(dest.B) && _destEntry != dest.A) goals.Add(dest.B);
        // Arriving at a goal node only counts if we then enter the destination edge without a U-turn.
        if (Nav.Edge == DestEdge) goals.Remove(Nav.Toward);
        var r = City.Route(Nav.Toward, Nav.From, goals) ?? City.Route(Nav.Toward, -1, goals);
        Route = r ?? new List<int>();
    }

    /// <summary>The node after the route's last node: the destination edge's far end.</summary>
    private int DestExitNode(int entryNode) => City.Edges[DestEdge].Other(entryNode);

    private void UpdateGuidance()
    {
        if (ParkingGuidance()) return;
        if (Nav.Edge < 0) return;
        double dist = Math.Max(0, Nav.DistToBox);
        var dest = City.Edges[DestEdge];
        if (Route.Count == 0)
        {
            double dd = Vec2.Dist(Player.Pos, DestPoint);
            RemainingDistance = dd;
            Instruction = dd < 12 ? "You have arrived — stop at the marked spot" : $"Destination ahead in {dd:0} m";
            InstructionIcon = "flag";
            return;
        }

        // Find the first maneuver that is not "straight on".
        var seq = new List<int> { Nav.From };
        seq.AddRange(Route);
        seq.Add(DestExitNode(Route[^1]));
        double acc = dist;
        RemainingDistance = dist + 2 * City.Nodes[Nav.Toward].Box;
        for (int k = 1; k + 1 < seq.Count; k++)
            RemainingDistance += k + 1 == seq.Count - 1 ? dest.Length / 2 : City.EdgeBetween(seq[k], seq[k + 1])!.Length;

        for (int k = 1; k + 1 < seq.Count; k++)
        {
            var d1 = (City.Nodes[seq[k]].Pos - City.Nodes[seq[k - 1]].Pos).Normalized;
            var d2 = (City.Nodes[seq[k + 1]].Pos - City.Nodes[seq[k]].Pos).Normalized;
            var nextEdge = City.EdgeBetween(seq[k], seq[k + 1])!;
            bool straight = Vec2.Dot(d1, d2) > 0.5;
            if (City.Nodes[seq[k]].Roundabout)
            {
                int exitNo = RoundaboutExitNumber(seq[k - 1], seq[k], seq[k + 1]);
                InstructionIcon = "roundabout";
                string when = acc < 8 ? "At" : $"In {acc:0} m, at";
                string nth = exitNo switch { 1 => "1st", 2 => "2nd", 3 => "3rd", _ => $"{exitNo}th" };
                Instruction = $"{when} the roundabout take the {nth} exit ({nextEdge.Name})";
                return;
            }
            if (!straight)
            {
                bool right = Vec2.Cross(d1, d2) > 0;
                InstructionIcon = right ? "right" : "left";
                string when = acc < 8 ? "Now" : $"In {acc:0} m";
                Instruction = $"{when}, turn {(right ? "right" : "left")} onto {nextEdge.Name}";
                return;
            }
            if (k + 1 == seq.Count - 1) break;
            acc += nextEdge.Length;
        }
        InstructionIcon = "straight";
        Instruction = $"Continue on {CurrentStreet} for {acc:0} m";
    }

    /// <summary>Exits are counted in the direction of travel round the ring, starting after the one you came in by.</summary>
    public int RoundaboutExitNumber(int from, int node, int to)
    {
        var n = City.Nodes[node];
        double thIn = (City.Nodes[from].Pos - n.Pos).Angle;
        var exits = n.Edges.Select(id => City.Edges[id]).Where(e => e.Other(node) != from && e.Allows(node))
            .Select(e => (node: e.Other(node), ang: ((thIn - (City.Nodes[e.Other(node)].Pos - n.Pos).Angle) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)))
            .OrderBy(x => x.ang).ToList();
        int idx = exits.FindIndex(x => x.node == to);
        return idx < 0 ? 1 : idx + 1;
    }

    private void CheckArrival()
    {
        if (Nav.Edge != DestEdge || Nav.InNode >= 0 || Waypoints.Count > 0) return;
        if (Vec2.Dist(Player.Pos, DestPoint) < 10 && Math.Abs(Player.Speed) < 0.4)
        {
            Finished = true;
            AddEvent(new DriveEvent(Time, Severity.Pass, "arrived", "Destination reached",
                $"You reached the destination after {DistanceDriven:0} m in {TimeSpan.FromSeconds(Time):mm\\:ss}.", "basics"));
        }
    }

    // ------------------------------------------------------------------ events

    private readonly Dictionary<string, double> _lastFault = new();

    /// <summary>Records a fault unless the same code fired within <paramref name="cooldown"/> seconds.</summary>
    private bool Fault(string code, Severity sev, string title, string detail, string lesson, double cooldown = 6)
    {
        if (_lastFault.TryGetValue(code, out var t) && Time - t < cooldown) return false;
        _lastFault[code] = Time;
        AddEvent(new DriveEvent(Time, sev, code, title, detail, lesson));
        return true;
    }

    private void Pass(string code, string title, string detail, string lesson)
        => AddEvent(new DriveEvent(Time, Severity.Pass, code, title, detail, lesson));

    private void AddEvent(DriveEvent e)
    {
        e = e with { LessonId = LessonFor(e.Code, e.LessonId) };
        Events.Add(e);
        NewEvents.Add(e);
    }

    public int Score
    {
        get
        {
            int s = 100;
            foreach (var e in Events)
                s -= e.Severity switch { Severity.Minor => 3, Severity.Serious => 10, Severity.Eliminatory => 25, _ => 0 };
            return Math.Max(0, s);
        }
    }

    public bool PassedExam => Events.All(e => e.Severity != Severity.Eliminatory) && Score >= 70;

    private int NewId() => _nextId++;

    private IEnumerable<IRoadUser> MovingUsers()
    {
        yield return Player;
        foreach (var v in Vehicles) if (v.Kind != VehicleKind.Parked) yield return v;
    }
}
