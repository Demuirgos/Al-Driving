namespace ElDriving.Sim;

/// <summary>
/// More of the guided drive's staging (see Simulation.Stages.cs): police officers and checkpoints, stopping and parking,
/// level crossings and trams, and the questions of law asked at the roadside.
/// </summary>
public sealed partial class Simulation
{
    /// <summary>A railway or tram line across the road, in the situations that have one.</summary>
    public Track? Rail { get; private set; }

    /// <summary>A police officer directs the traffic at this node: his signals replace the lights.</summary>
    private int _officerNode = -1;

    /// <summary>Officer poses, as pedestrian outfits for the renderers (POSE in wwwroot/js/drive/people.js).</summary>
    private const int OfficerAtRest = 7, OfficerArmUp = 8, OfficerArmsOut = 9, OfficerPullOver = 10, OfficerSalutes = 11, OfficerReads = 12, OfficerSendsOff = 13;

    /// <summary>The front bumper's distance along the planned path.</summary>
    private double Front => _pilot!.S + Player.Length / 2;

    /// <summary>How far right of the planned lane our car is, m.</summary>
    private double SideOfPath()
    {
        var (pt, d) = _pilot!.Path.Sample(_pilot.S);
        return Vec2.Dot(Player.Pos - pt, d.Right);
    }

    private Pedestrian Officer(Vec2 at, Vec2 facing, int pose)
    {
        // A scripted pedestrian who waits for ever: he never steps off his spot.
        var p = new Pedestrian
        {
            Id = NewId(), Edge = -1, From = at, To = at, Pos = at, Scenario = true, Outfit = pose, Heading = facing,
            Pace = 0, BasePace = 0, TriggerDistance = -1, Timer = -1e9
        };
        Pedestrians.Add(p);
        return p;
    }

    /// <summary>No parked car and no zebra on the right-hand kerb of p → n between these distances from p, m.</summary>
    private bool KerbClear(Spot s, double from, double to)
    {
        var e = EdgeOf(s.P, s.N);
        var a = City.Nodes[s.P].Pos;
        if (e.HasCrosswalk)
        {
            var cw = City.Nodes[e.A].Pos + e.Dir * e.CrosswalkS;
            double at = Vec2.Dot(cw - a, s.D);
            if (at > from - 10 && at < to + 10) return false;
        }
        var mid = a + s.D * ((from + to) / 2);
        return !City.ParkedNear(mid, (to - from) / 2 + 10).Any(c =>
        {
            var rel = new Vec2(c.X, c.Y) - a;
            double along = Vec2.Dot(rel, s.D), side = Vec2.Dot(rel, s.D.Right);
            return side > 0 && Math.Abs(side - e.ParkLat) < 2 && along > from - 3 && along < to + 3;
        });
    }

    /// <summary>A town street whose right-hand kerb is free, near where the drive is (the parked cars are known only where the city is built).</summary>
    private Spot? FreeKerb(IEnumerable<Spot> spots, Func<Spot, bool> free)
    {
        foreach (var s in spots.OrderBy(s => Vec2.Dist(City.Nodes[s.N].Pos, Config.Near ?? City.NodePos(11, 11))).Take(60))
        {
            City.UpdateStreaming(City.Nodes[s.N].Pos);
            if (free(s)) return s;
        }
        return null;
    }

    /// <summary>Pulled in to the edge of the carriageway, m right of the lane centre.</summary>
    private double KerbLateral(Edge e) => e.Half - e.LaneOff - Player.Width / 2 - 0.2;

    // ---- the police

    private Stage PoliceStop()
    {
        var s = Choose(TownSpots().Where(s => Control(s.P, s.N) == ApproachControl.Light && !City.Nodes[s.N].Roundabout && Exit(s.N, s.D) >= 0),
            s => s.N, "a police officer");
        var (st, stop, _) = Junction(s, Exit(s.N, s.D), before: 30, speed: 10);
        SetLight(s.N, s.D, LightColor.Green, 0);
        st.Cues.Add((st.DecideS - 40, () => SetLight(s.N, s.D, LightColor.Green, 0)));
        st.OnDecide = () => SetLight(s.N, s.D, LightColor.Green, 0.5);
        _officerNode = s.N;
        // In the middle of the junction, a little to the left of our way through it, facing us with his arm up.
        var cop = Officer(City.Nodes[s.N].Pos - s.D.Right * 0.8, -s.D, OfficerArmUp);
        st.Mark = () => cop;
        st.Do[0] = Drive(p => p.StopAt = stop.BoxS - 1);
        st.Do[1] = Drive(p => { p.IgnorePriority = true; p.SpeedCap = 10; });
        st.Do[2] = Drive(p => { p.IgnorePriority = true; p.SpeedCap = 4; });
        double still = 0;
        st.Each = () =>
        {
            still = Math.Abs(Player.U) < 0.5 ? still + Dt : 0;
            if (Front > stop.BoxS + 0.8)
                Fault("guided-officer", Severity.Eliminatory, "Did not obey the police officer",
                    "An officer's raised arm means stop for everyone arriving at the junction, whatever the lights show. His signals come before the lights and the signs.", "signs", 60);
        };
        st.Done = () => still > 2.5 && SinceDecision > 2.5;
        st.TimeLimit = 16;
        return st;
    }

    private Stage PoliceGo()
    {
        var s = Choose(TownSpots().Where(s => Control(s.P, s.N) == ApproachControl.Light && !City.Nodes[s.N].Roundabout && Exit(s.N, s.D) >= 0
            && Source(s.N, s.D.Right) >= 0), s => s.N, "a police officer");
        var (st, stop, _) = Junction(s, Exit(s.N, s.D), before: 24, speed: 9);
        // Red for us all along (the cross street has green), and it stays red for a while after the question.
        SetLight(s.N, s.D.Right, LightColor.Green, 0);
        st.Cues.Add((st.DecideS - 40, () => SetLight(s.N, s.D.Right, LightColor.Green, 0)));
        st.OnDecide = () => SetLight(s.N, s.D.Right, LightColor.Green, 0.5);
        _officerNode = s.N;
        // Side-on to us: he faces the cross street, arms out towards us and behind us.
        var cop = Officer(City.Nodes[s.N].Pos - s.D.Right * 0.8, s.D.Right, OfficerArmsOut);
        st.Mark = () => cop;
        // The car on the right has the green light but faces the officer: it waits.
        int from = Source(s.N, s.D.Right);
        int on = Exit(s.N, -s.D.Right);
        var car = AddVehicle(PathAlong(on >= 0 ? [from, s.N, on] : [from, s.N]), 0, VehicleKind.Car, _rng.Next(8), 0, scenario: true);
        car.S = StopAtNode(car.Path, s.N).BoxS - car.Length / 2 - 1.2;
        car.Speed = 0;
        car.Place();
        st.NoStopBefore = stop.BoxS + 2;
        st.Do[0] = Drive(p => { p.IgnorePriority = true; p.SpeedCap = 7; });
        st.Do[1] = Drive(p => p.StopAt = stop.BoxS - 1);
        st.Do[2] = Drive(p => p.StopAt = stop.BoxS - 1);
        st.TimeLimit = 14;
        return st;
    }

    /// <summary>A gendarme at the side of a country road waves us over. With <paramref name="question"/>, the car pulls over by itself and a question of law follows.</summary>
    private Stage Checkpoint(bool question)
    {
        // Around the middle of a straight run (the nodes along it are not junctions).
        var run = Choose(Runs(3, OpenRoad), r => r[1], "a police checkpoint");
        var path = PathAlong(run);
        var e = EdgeOf(run[2], run[3]);
        double at = Along(path, City.Nodes[run[2]].Pos) + 10;
        var (pt, d) = path.Sample(at);
        var cop = PostOfficer(pt + d.Right * (e.Half - e.LaneOff + 0.9), -d, OfficerPullOver);
        double kerb = KerbLateral(e), stopAt = at - (question ? 4.5 : 8);
        Plan.SpeedCap = 11;
        var st = new Stage { Path = path, StartS = Math.Max(2, at - (question ? 46 : 120)), Speed = question ? 7 : 11, EndS = at + 30, Mark = () => cop, TimeLimit = 26 };
        void PullOver(PilotPlan p) { p.Signal = 1; p.SignalUntil = double.PositiveInfinity; p.Lateral = kerb; p.StopAt = stopAt; p.SpeedCap = 7; }
        if (question)
        {
            PullOver(Plan);
            // He comes to the window, salutes and holds out his hand: that is when the question is asked.
            st.DecideWhen = () =>
            {
                AttendDriver(cop, Dt, Math.Abs(Player.U) < (_visit == VisitStep.AtPost ? 0.7 : 1));   // (the car creeps the last bit)
                return _visit == VisitStep.Greeting && Time - _visitAt > 2.2 || _pilotStopped > 25;
            };
            return st;   // no answer is driven: they are questions of law
        }
        st.DecideWhen = () => at - Front < 58;
        st.Do[0] = Drive(PullOver);
        st.Do[1] = Drive(p => p.SpeedCap = 8);
        st.Do[2] = Drive(p => p.StopAt = at - 22);
        double still = 0;
        bool stopped = false;
        st.Each = () =>
        {
            still = Math.Abs(Player.U) < 0.5 ? still + Dt : 0;
            AttendDriver(cop, Dt, stopped && still > 0.5);
            double gap = Ahead(cop) - Player.Length / 2;
            if (!stopped && gap < -1.5)
                Fault("guided-police", Severity.Eliminatory, "Did not stop for the police",
                    "A gendarme waving you to the side is an order to stop. Signal right and pull over where he shows you.", "basics", 60);
            if (stopped || still < 1.2 || gap is < -1.5 or > 30) return;
            stopped = true;
            if (SideOfPath() < kerb - 0.35)
                Fault("guided-police-lane", Severity.Serious, "Stopped in the traffic lane",
                    "Pull right over to the side, where the officer shows you, so that the traffic can go by and nobody is in danger.", "parking", 60);
            if (Time - _signalRightAt > 8)
                Fault("guided-police-signal", Severity.Minor, "Pulled over without signalling",
                    "Even when the police ask you to stop, check the mirror and signal right before you pull over.", "parking", 60);
        };
        st.Done = () => stopped && still > 2;
        return st;
    }

    /// <summary>A question of law while driving along: the answers are only answers.</summary>
    private Stage Talk()
    {
        var s = Choose(TownSpots().Where(s => Flows(s.P, s.N) && Exit(s.N, s.D) >= 0 && RunUp(s.P, s.D) >= 0), s => s.N, "a quiet street");
        var (st, _, _) = Junction(s, Exit(s.N, s.D), before: 40);
        return st;
    }

    // ---- stopping and parking

    private Stage ParallelPark()
    {
        const double space = 6.6;
        double at = 0;
        var found = FreeKerb(TownSpots().Where(s => Flows(s.P, s.N) && Exit(s.N, s.D) >= 0 && RunUp(s.P, s.D) >= 0), s =>
        {
            double len = Vec2.Dist(City.Nodes[s.P].Pos, City.Nodes[s.N].Pos) - BoxOf(s.P) - BoxOf(s.N);
            if (len < 60) return false;
            at = BoxOf(s.P) + len * 0.55;
            return KerbClear(s, at - 14, at + 14);
        });
        var s = found ?? throw new InvalidOperationException("No free kerb to park");
        var e = EdgeOf(s.P, s.N);
        var path = PathAlong([RunUp(s.P, s.D), s.P, s.N, Exit(s.N, s.D)]);
        var centre = City.Nodes[s.P].Pos + s.D * at;
        double sp = Along(path, centre);

        ParkTask = ParkKind.Parallel;
        ParkPos = centre + s.D.Right * e.ParkLat;
        ParkAngle = s.D.Angle;
        ParkLength = space;
        ParkWidth = 2.1;

        // The two cars either side of the space, as parked cars stand: on the parking strip.
        var own = Path.Build(City, [s.P, s.N]);
        double so = Along(own, centre);
        Vehicle Parked(int side)
        {
            var v = AddVehicle(own, so, VehicleKind.Car, _rng.Next(8), 0, scenario: true);
            v.S = so + side * (space / 2 + v.Length / 2);
            v.Speed = 0;
            v.Lateral = v.LateralTarget = e.ParkLat - e.LaneOff;
            v.Place();
            return v;
        }
        var behind = Parked(-1);
        var ahead = Parked(1);
        double frontOfIt = sp + space / 2 + ahead.Length;

        Plan.SpeedCap = 7;
        double pastP = StopAtNode(path, s.P).ExitS;
        var st = new Stage { Path = path, StartS = Math.Max(pastP - 20, sp - 55), Speed = 7, EndS = sp + 90, TimeLimit = 100 };
        // Signal once through the junction behind (before it, the signal would say we turn there).
        st.Cues.Add((Math.Max(pastP + 3, sp - 35), () => { Plan.Signal = 1; Plan.SignalUntil = double.PositiveInfinity; Plan.SpeedCap = 5; }));
        // Level with the car in front of the space, about a metre from it.
        Plan.StopAt = frontOfIt + 0.4;
        Plan.Lateral = -0.3;
        st.DecideWhen = () => Player.U < 0.4 && Front > sp + 1;

        // The answers are low-speed manoeuvres (see ParkInto); driving it is judged as the exam judges a créneau.
        bool parked = false;
        double held = 0, away = 0;
        st.Do[0] = () => { NewPlan(p => { p.Signal = 1; p.SignalUntil = double.PositiveInfinity; }); Plan.Manoeuvre = ParkInto(() => parked = true); };
        st.Do[1] = () => { NewPlan(p => { p.Signal = 1; p.SignalUntil = double.PositiveInfinity; }); Plan.Manoeuvre = NoseIn(behind, ahead, () => parked = true); };
        st.Do[2] = () => { NewPlan(); Plan.Manoeuvre = ReverseAlongside(() => parked = true); };
        st.Each = () =>
        {
            held = parked && Math.Abs(Player.U) < 0.15 ? held + Dt : 0;
            // Handbrake on, but not in the space: that is where the learner means to stay.
            away = GuidedPhase == GuidedPhase.Driving && Math.Abs(Player.U) < 0.15 && (_keys & InputKeys.Brake) != 0 && Vec2.Dist(Player.Pos, ParkPos) > 2.6 ? away + Dt : 0;
            if (Finished || !double.IsNaN(_endAt) || parked && GuidedPhase == GuidedPhase.Playing || !(Front > sp + 28 || SinceDecision > st.TimeLimit - 0.2 || away > 5)) return;
            Fault("guided-park-none", Severity.Minor, "Did not park",
                "You were to park in the space between the two cars: reverse into it, then put the handbrake on (Space) to finish.", "parking", 60);
            _endAt = Time + 1.3;
        };
        st.Done = () =>
        {
            if (GuidedPhase == GuidedPhase.Playing) return held > 1.2;
            if (!Finished) return false;
            Finished = false;   // the guided drive goes on
            return true;
        };
        return st;
    }

    // ---- the parking manoeuvres of the autopilot

    /// <summary>Pedals and wheel for a wanted speed (m/s, negative in reverse; 0: stop and hold with the handbrake).</summary>
    private (InputKeys, DriveAxes) Creep(double v, double steer)
    {
        double u = Player.U;
        var keys = InputKeys.None;
        double gas = 0, foot = 0;
        if (v == 0)
        {
            if (Math.Abs(u) < 0.2) keys = InputKeys.Brake;
            else if (u > 0) foot = 0.6;               // the brake
            else gas = 0.6;                           // forward pedal while rolling back: the brake (automatic)
        }
        else if (v < 0)
        {
            if (u > 0.3) foot = 0.6;
            else if (u > v) foot = MathUtil.Clamp(0.12 + (u - v) * 0.5, 0.06, 0.45);   // in reverse this pedal is the gas
            else if (u < v - 0.25) gas = 0.3;
        }
        else
        {
            if (u < -0.3) gas = 0.6;
            else if (u < v) gas = MathUtil.Clamp(0.12 + (v - u) * 0.5, 0.06, 0.45);
            else if (u > v + 0.25) foot = 0.3;
        }
        return (keys, new DriveAxes(MathUtil.Clamp(steer, -1, 1), gas, foot));
    }

    /// <summary>
    /// The créneau: back straight until the two arcs fit, full lock towards the kerb, then the other way until the car is
    /// parallel, a touch forward or back to centre it, and the handbrake.
    /// </summary>
    private Func<double, (InputKeys, DriveAxes)> ParkInto(Action done)
    {
        int phase = 0, sense = 0;
        double wait = 0;
        return dt =>
        {
            var p = Player;
            var d = Vec2.FromAngle(ParkAngle);
            var rearTarget = ParkPos - d * p.CgToRear;
            var rear = p.Pos - p.Heading * p.CgToRear;
            double along = Vec2.Dot(rear - rearTarget, d), lat = Vec2.Dot(rearTarget - rear, d.Right);
            double psi = MathUtil.WrapAngle(p.Angle - ParkAngle);
            double r = p.Wheelbase / Math.Tan(p.Profile.MaxSteer * 0.95);   // the rear axle's turning radius at full lock
            switch (phase)
            {
                case 0:   // stop and look
                    wait += dt;
                    if (wait > 1.2) phase = 1;
                    return Creep(0, 0);
                case 1:   // straight back until the S-curve that ends in the space begins
                {
                    double th = Math.Acos(Math.Clamp(1 - lat / (2 * r), -1, 1)), need = 2 * r * Math.Sin(th);
                    if (along <= need + 0.35) phase = 2;
                    return Creep(-0.7, 0);
                }
                case 2:   // full lock towards the kerb
                    if (sense == 0 && Math.Abs(psi) > 0.05) sense = Math.Sign(psi);
                    if (sense != 0 && lat <= r * (1 - Math.Cos(psi)) + 0.05) phase = 3;
                    return Creep(-0.6, 1);
                case 3:   // the other way, until parallel
                {
                    double e = psi * sense;
                    if (e < 0.03) { phase = 4; wait = 0; }
                    return Creep(-0.5, -MathUtil.Clamp(e / 0.2, -1, 1));
                }
                case 4:   // centre the car in the space, wheels straight
                {
                    double off = Vec2.Dot(p.Pos - ParkPos, d);
                    if (Math.Abs(off) < 0.25 && Math.Abs(p.U) < 0.2) { wait += dt; if (wait > 0.4) { phase = 5; done(); } return Creep(0, 0); }
                    return Creep(off > 0 ? -0.4 : 0.4, 0);
                }
                default:
                    return Creep(0, 0);
            }
        };
    }

    /// <summary>The wrong way: back level with the car behind, then nose first towards the kerb, until the front car is in the way.</summary>
    private Func<double, (InputKeys, DriveAxes)> NoseIn(Vehicle behind, Vehicle ahead, Action done)
    {
        int phase = 0;
        double wait = 0;
        return dt =>
        {
            var p = Player;
            var d = Vec2.FromAngle(ParkAngle);
            double along = Vec2.Dot(p.Pos - ParkPos, d), psi = MathUtil.WrapAngle(p.Angle - ParkAngle);
            double frontGap = Vec2.Dot(ahead.Pos - ParkPos, d) - ahead.Length / 2 - (along + p.Length / 2 * Math.Cos(psi));
            switch (phase)
            {
                case 0:
                    wait += dt;
                    if (wait > 1.2) phase = 1;
                    return Creep(0, 0);
                case 1:   // back until the front bumper is level with the back of the space
                    if (along + p.Length / 2 <= -1.2) { phase = 2; wait = 0; }
                    return Creep(-0.8, 0);
                case 2:
                    wait += dt;
                    if (wait > 0.6 && Math.Abs(p.U) < 0.2) phase = 3;
                    return Creep(0, 1);
                case 3:   // forwards, wheel to the right, until the car in front is too close
                    if (frontGap < 0.6 || Math.Abs(psi) > 0.6) { phase = 4; done(); }
                    return Creep(0.6, 1);
                default:
                    return Creep(0, 0);
            }
        };
    }

    /// <summary>The other wrong way: back to be level with the space, and stop there in the lane.</summary>
    private Func<double, (InputKeys, DriveAxes)> ReverseAlongside(Action done)
    {
        bool there = false;
        return dt =>
        {
            var p = Player;
            var d = Vec2.FromAngle(ParkAngle);
            double off = Vec2.Dot(p.Pos - ParkPos, d), psi = MathUtil.WrapAngle(p.Angle - ParkAngle);
            if (!there && off < 0.3) { there = true; done(); }
            return there ? Creep(0, 0) : Creep(-0.8, 0);
        };
    }

    private Stage ParkCorner()
    {
        Edge? exitEdge = null;
        var found = FreeKerb(TownSpots().Where(s => Flows(s.P, s.N) && City.Nodes[s.N].Degree > 2 && RunUp(s.P, s.D) >= 0
            && Exit(s.N, s.D) is >= 0 and var x && Plain(s.N, x)), s =>
        {
            int x = Exit(s.N, s.D);
            double len = Vec2.Dist(City.Nodes[s.P].Pos, City.Nodes[s.N].Pos) - BoxOf(s.P) - BoxOf(s.N);
            double lenOut = Vec2.Dist(City.Nodes[s.N].Pos, City.Nodes[x].Pos) - BoxOf(s.N) - BoxOf(x);
            if (len < 50 || lenOut < 40) return false;
            double end = len + BoxOf(s.P);
            exitEdge = EdgeOf(s.N, x);
            return KerbClear(s, end - 30, end) && KerbClear(new Spot(s.N, x, s.D), BoxOf(s.N), BoxOf(s.N) + 30);
        });
        var s = found ?? throw new InvalidOperationException("No free corner to park");
        var e = EdgeOf(s.P, s.N);
        var (st, stop, _) = Junction(s, Exit(s.N, s.D), before: 36, speed: 8);
        Plan.SpeedCap = 8.5;
        st.EndS = stop.ExitS + 75;
        st.TimeLimit = 32;
        double kerb = KerbLateral(e), after = stop.ExitS + 5 + Player.Length + 3;
        void Signal(PilotPlan p) { p.Signal = 1; p.SignalUntil = double.PositiveInfinity; }
        st.Do[0] = Drive(p => { p.StopAt = after; p.SpeedCap = 6; });
        st.Do[1] = Drive(p => { Signal(p); p.StopAt = stop.BoxS - 1.2; p.Lateral = kerb; p.SpeedCap = 6; });
        st.Do[2] = Drive(p => p.StopAt = stop.BoxS - 9);
        double still = 0;
        bool judged = false;
        st.Each = () =>
        {
            // The right answer pulls in only once through the junction (the kerb line would cut the corner).
            if (_script == 0 && Front > stop.ExitS + 1 && Plan.Signal == 0) { Signal(Plan); Plan.Lateral = KerbLateral(exitEdge!); }
            still = Math.Abs(Player.U) < 0.5 ? still + Dt : 0;
            if (!judged && Front > stop.ExitS + 60)
            {
                judged = true;
                Fault("guided-park-none", Severity.Minor, "Did not stop",
                    "You were to stop here: pull in on the right, at least 5 m after the junction.", "parking", 60);
            }
            if (judged || still < 2.5) return;
            judged = true;
            double front = Front, rear = front - Player.Length;
            if (SideOfPath() < KerbLateral(e) - 0.35)
                Fault("guided-double-park", Severity.Serious, "Stopped in the traffic lane",
                    "To stop, pull right in to the kerb or into a parking space. Stopping in the lane, even with the hazard lights on, is double parking: it blocks everyone.", "parking", 60);
            else if (front > stop.BoxS - 5 && rear < stop.ExitS + 5)
                Fault("guided-park-corner", Severity.Serious, "Stopped too close to the junction",
                    "Keep at least 5 m from a junction, more where the signs say. A car at the corner hides those who come out and blocks those who turn.", "parking", 60);
        };
        st.Done = () => judged && still > 2.5;
        return st;
    }

    // ---- railways and trams

    private Stage LevelCrossing()
    {
        var run = Choose(Runs(3, OpenRoad), r => r[1], "a level crossing");
        var path = PathAlong(run);
        double cross = Along(path, City.Nodes[run[2]].Pos) + 16;
        var (pt, d) = path.Sample(cross);
        var e = EdgeOf(run[2], run[3]);
        var rail = Rail = new Track { At = pt - d.Right * e.LaneOff, Dir = d.Right, Half = 150, TrainLength = 62 };
        bool fromRight = _rng.Next(2) == 0;
        double line = cross - rail.Width / 2 - 4.5;   // where we wait, before the barrier
        Plan.SpeedCap = 13;
        var st = new Stage { Path = path, StartS = Math.Max(2, cross - 130), Speed = 13, DecideS = cross - 44, EndS = cross + 40, TimeLimit = 34 };
        st.Done = () => Front > cross + rail.Width / 2 + Player.Length + 4;
        st.Mark = () => rail.HasTrain && rail.Speed > 0 ? rail : null;
        // The train is about 6 s away when the lights come on.
        st.OnDecide = () => rail.Send(230, 33, fromRight);
        st.Do[0] = Drive(p => p.StopAt = line);
        st.Do[1] = Drive(p => { p.IgnorePriority = true; p.IgnoreTraffic = true; p.SpeedSet = 17; });
        st.Do[2] = Drive(p => p.SpeedCap = 4.5);
        st.Each = () =>
        {
            if (_script == 0 && !rail.Flashing && rail.Barrier < 0.3) Plan.StopAt = double.NaN;
            double front = Front;
            if (rail.Busy && front > cross - rail.Width / 2 - 1.2 && front - Player.Length < cross + rail.Width / 2 + 1)
                Fault("guided-rail", Severity.Eliminatory, "Crossed the railway with the lights flashing",
                    "Flashing red lights at a level crossing mean stop, as a red light does. A train cannot stop or swerve: wait until the lights are off and the barriers up.", "signs", 60);
        };
        return st;
    }

    private Stage TramFromLeft()
    {
        var s = Choose(TownSpots().Where(s => Control(s.P, s.N) == ApproachControl.PriorityRight && Exit(s.N, s.D) >= 0
            && Source(s.N, -s.D.Right) >= 0 && Exit(s.N, s.D.Right, any: true) >= 0), s => s.N, "a tram line");
        var (st, stop, _) = Junction(s, Exit(s.N, s.D), before: 18);
        var n = City.Nodes[s.N];
        double reach = Math.Min(Vec2.Dist(n.Pos, City.Nodes[Source(s.N, -s.D.Right)].Pos), Vec2.Dist(n.Pos, City.Nodes[Exit(s.N, s.D.Right, any: true)].Pos));
        // One track down the middle of the cross street; the tram comes from our left.
        var rail = Rail = new Track { Tram = true, At = n.Pos, Dir = s.D.Right, Half = reach - 6, TrainLength = 32 };
        const double tramSpeed = 8.5;
        st.Cues.Add((st.DecideS - 40, () => rail.Send(rail.TrainLength / 2 + 30 + tramSpeed * 5, tramSpeed, fromPlus: false)));
        st.OnDecide = () =>
        {
            if (!rail.HasTrain) rail.Send(0, tramSpeed, fromPlus: false);
            rail.TrainS = -(rail.TrainLength / 2 + 30);
        };
        st.Mark = () => rail.HasTrain ? rail : null;
        st.Do[0] = Drive();
        st.Do[1] = Barge(6.5);
        st.Do[2] = Barge(9, horn: true);
        st.Each = () =>
        {
            if (_script == 0) Plan.StopAt = rail.Gone ? double.NaN : stop.BoxS - 1;
            if (!rail.Gone && rail.ArrivesIn < 4.5 && Front > stop.BoxS + 0.5 && Front - Player.Length < stop.ExitS)
                Fault("guided-tram", Severity.Eliminatory, "Cut in front of the tram",
                    "Give way to trams wherever they come from: they cannot swerve, and need a long way to stop.", "priorities", 60);
        };
        st.Done = () => rail.Gone && Front > stop.ExitS + 4;
        return st;
    }
}
