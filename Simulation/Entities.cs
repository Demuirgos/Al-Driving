namespace ElDriving.Sim;

public enum VehicleKind { Car = 0, Truck = 1, Ambulance = 2, Parked = 3, Bus = 4, Taxi = 5, Scooter = 6, Van = 7, Tractor = 8, Cart = 9 }
public enum CarModel { Sedan, Hatchback, Suv, Pickup }

public sealed record CarModelProfile(
    string Name, double Length, double Width, double Wheelbase, double Mass, double Inertia,
    double CgToFront, double CgToRear, double CgHeight, double PowerFactor, double HandlingFactor);

public static class CarModels
{
    public static CarModelProfile Get(CarModel model) => model switch
    {
        CarModel.Sedan => new("Sedan", 4.55, 1.80, 2.70, 1420, 2350, 1.18, 1.52, 0.55, 1.0, 1.0),
        CarModel.Hatchback => new("Hatchback", 4.05, 1.75, 2.55, 1120, 1650, 1.05, 1.50, 0.52, 1.05, 1.0),
        CarModel.Suv => new("SUV", 4.68, 1.92, 2.80, 1880, 3800, 1.22, 1.58, 0.72, 0.92, 0.87),
        CarModel.Pickup => new("Pickup", 5.25, 1.95, 3.10, 2120, 4900, 1.35, 1.75, 0.78, 0.82, 0.83),
        _ => throw new ArgumentOutOfRangeException(nameof(model))
    };
}

public enum BrakeTestState { None, Following, Braking, Holding, Done }

/// <summary>Bad habits of a driver who does not always follow the code.</summary>
[Flags]
public enum Habit
{
    None = 0, RunsRed = 1, RollingStop = 2, NoSignal = 4, Speeder = 8, Tailgater = 16, ForcesWay = 32,
    CutsIn = 64, IllegalOvertake = 128, Distracted = 256, DoubleParks = 512,
    /// <summary>Drives erratically: weaves across the lane, brakes for nothing, surges (drunk, on the phone, in a hurry).</summary>
    Erratic = 1024
}

/// <summary>What an erratic driver is doing just now.</summary>
public enum ErraticMode { None, Weave, PhantomBrake, Surge, Swerve }

/// <summary>A dent in a body, in the vehicle's own frame: X forward, Y to the right, D depth (m).</summary>
public readonly record struct Dent(double X, double Y, double D);

/// <summary>Damage carried by a vehicle: dents where it was hit, and a total from 0 (intact) to 1 (wrecked).</summary>
public sealed class Damage
{
    public readonly List<Dent> Dents = new();
    public double Total;
    public int Version;
    public double Front, Rear, Left, Right;

    /// <summary>
    /// Records a blow at a point in the vehicle's frame (pushed onto the body outline). Severity grows with the
    /// square of the impact speed, as the energy does; repeated hits in one place deepen the dent.
    /// </summary>
    public double LastHitTime = -99, LastImpact;

    public double Hit(double lx, double ly, double impactSpeed, double length, double width, double time)
    {
        if (impactSpeed < 1.2) return 0;
        // A body pressed against something keeps touching it: one blow, not one per tick.
        if (time - LastHitTime < 0.6 && impactSpeed < LastImpact + 1) return 0;
        LastHitTime = time; LastImpact = impactSpeed;
        double sev = Math.Min(0.6, 0.0035 * impactSpeed * impactSpeed);
        double hl = length / 2, hw = width / 2;
        lx = Math.Clamp(lx, -hl, hl); ly = Math.Clamp(ly, -hw, hw);
        // Onto the nearest side of the outline.
        double dxs = hl - Math.Abs(lx), dys = hw - Math.Abs(ly);
        if (dxs < dys) lx = Math.Sign(lx == 0 ? 1 : lx) * hl; else ly = Math.Sign(ly == 0 ? 1 : ly) * hw;
        double depth = Math.Min(0.32, 0.05 + sev * 0.55);
        int merged = -1;
        for (int k = 0; k < Dents.Count; k++)
            if (Math.Abs(Dents[k].X - lx) < 0.6 && Math.Abs(Dents[k].Y - ly) < 0.6) { merged = k; break; }
        if (merged >= 0) { var d = Dents[merged]; Dents[merged] = d with { D = Math.Min(0.4, d.D + depth * 0.6) }; }
        else if (Dents.Count < 10) Dents.Add(new Dent(lx, ly, depth));
        else
        {
            int k = 0; for (int q = 1; q < Dents.Count; q++) if (Dents[q].D < Dents[k].D) k = q;
            Dents[k] = new Dent(lx, ly, Math.Max(depth, Dents[k].D));
        }
        Total = Math.Min(1, Total + sev);
        if (lx >= hl - 0.01) Front = Math.Min(1, Front + sev * 1.6);
        else if (lx <= -hl + 0.01) Rear = Math.Min(1, Rear + sev * 1.6);
        else if (ly < 0) Left = Math.Min(1, Left + sev * 1.6);
        else Right = Math.Min(1, Right + sev * 1.6);
        Version++;
        return sev;
    }
}

/// <summary>A traffic mistake made by another road user, logged for the examiner's remarks.</summary>
public enum MistakeKind { RedLight, RollingStop, ForcedWay, CutIn, IllegalOvertake, Jaywalk, Erratic, Crash }

public interface IRoadUser
{
    Vec2 Pos { get; }
    Vec2 Heading { get; }
    double Speed { get; }
    double Length { get; }
    double Width { get; }
}

public sealed class Vehicle : IRoadUser
{
    public int Id;
    public VehicleKind Kind;
    public CarModel Model;
    public int Color;
    public Path Path = null!;
    public double S;
    public double Lateral;
    public double LateralTarget;
    public double Cruise = 99;        // a cap on speed (slow vehicles, scenario timing)
    public double CruiseFactor = 1;   // share of the usual speed for the kind of road
    public bool Siren;
    public bool Hazard;
    public bool Braking;
    public bool Done;
    public bool IsScenario;
    public int Signal; // -1 left, +1 right
    public int LeadId = -1;           // who this vehicle was following last tick (0 = the player)

    // intersection state
    public int StopDoneNode = -1;
    public double StoppedTime;
    public double WaitTime;
    public int WaitNode = -1;

    // overtaking / obstacle bypass
    public IRoadUser? Bypass;

    // driver personality (Intelligent Driver Model parameters)
    public double Aggression = 0.5;  // 0 calm .. 1 assertive
    public double Accel = 2.2;       // comfortable acceleration, m/s²
    public double Decel = 3.0;       // comfortable braking, m/s²
    public double Headway = 1.4;     // desired time gap to the vehicle ahead, s
    public double MinGap = 2.2;      // bumper gap when stopped in a queue, m
    public double Reaction = 0.6;    // delay before moving off once the way is clear, s
    public double SpeedFactor = 0.95; // share of the speed limit this driver aims for
    public double HoldTimer;
    public bool Squeezing;           // edging towards the kerb to get past someone straddling the centre line

    // taxis picking up passengers
    public double PulloverS = double.NaN;
    public double PulloverTimer;
    public double NextPulloverAt;

    // bad habits
    public Habit Habits;
    public int DecidedNode = -1;          // the junction a habit decision was taken for
    public bool DecidedBreak;             // ...and whether this driver breaks the rule there
    public int ForceRunRedNode = -1;      // scenario: runs this red light whatever happens
    public int CutInPhase;                // scenario: 1 coming up alongside, 2 cutting in, 3 done
    public double CutInTimer;

    // scenario hooks
    public double RendezvousLead;         // arrive this many seconds before the player
    public int RendezvousNode = -1;       // drive so as to meet the player at this node
    public double RendezvousS = double.NaN; // or at this path distance (obstacle scenario)
    public BrakeTestState BrakeTest;
    public double BrakeTimer;

    public Vec2 Pos { get; set; }
    public Vec2 Heading { get; set; } = new(1, 0);
    public double Speed { get; set; }
    public double Length { get; set; } = 4.4;
    public double Width { get; set; } = 1.8;

    public double LatVel;   // rate of change of Lateral, m/s
    public double StruckTimer;  // hit (by the learner or in a crash): stopped with the hazards on for this long, s
    public readonly Damage Damage = new();
    public bool Lights;                  // dipped headlights on
    public ErraticMode Erratic;          // what an erratic driver is doing now
    public double ErraticTimer, NextErraticAt;
    public int ErraticSide = 1;
    public double KnockYaw;              // left askew by a crash, rad
    public bool StruckHazard;
    public double Wander, WanderPhase;   // a driver's slow drift about the lane centre, m
    public double YawRate, LatAccel;     // for the renderer's body roll (smoothed)
    private double _prevAngle = double.NaN;
    public bool Heavy => Kind is VehicleKind.Truck or VehicleKind.Bus;
    public bool Slow => Kind is VehicleKind.Tractor or VehicleKind.Cart;
    public double Acc;      // current longitudinal acceleration (jerk-limited), m/s²

    public void Place(double dt = 0)
    {
        // Heading is the chord across roughly the wheelbase, so the body turns smoothly through curves,
        // and it yaws towards the side it is moving to when changing its lateral position.
        double half = Math.Clamp(Length * 0.3, 0.5, 2.0);
        var h = Path.HeadingAt(S, half);
        Pos = Path.Sample(S).pos + h.Right * (Lateral + Wander);
        double yaw = Math.Atan2(LatVel, Math.Max(Speed, 1.0)) + KnockYaw;
        Heading = Math.Abs(yaw) < 1e-4 ? h : Vec2.FromAngle(h.Angle + yaw);
        // Yaw rate and sideways acceleration, smoothed, so the renderer can lean the body in bends.
        double ang = Heading.Angle;
        if (dt > 0 && !double.IsNaN(_prevAngle))
        {
            double rate = Math.Clamp(MathUtil.WrapAngle(ang - _prevAngle) / dt, -1.5, 1.5);
            YawRate += (rate - YawRate) * Math.Min(1, dt * 5);
            LatAccel = Math.Clamp(YawRate * Speed, -8, 8);
        }
        _prevAngle = ang;
    }
}

public enum PedState { Waiting, Crossing, Done, Walking }

public sealed class Pedestrian : IRoadUser
{
    public int Id;
    public int Color;
    public int Edge;
    public Vec2 From, To;
    public PedState State;
    public double TriggerDistance = 14;
    public bool Scenario;
    public double Timer;
    public bool Child;
    public int Outfit;               // clothing style for the renderer (6 = sheep)
    public bool Animal;              // part of a herd crossing a country road
    public double Pace = 1.35;       // walking speed, m/s
    public double BasePace = 1.35;
    public bool OnCrosswalk;         // crossing on a zebra crossing (priority over vehicles)
    public bool Jaywalk;             // crossing away from any crossing
    public bool Reckless;            // crosses wherever, whenever, with only a glance
    public int WaitLightNode = -1;   // waiting at a corner for the traffic on WaitLightDir to have red
    public Vec2 WaitLightDir;
    public int ResumeEdge = -1, ResumeSide, ResumeDir;   // where to walk on after crossing
    public double ResumeS;

    // walking along the pavement (ambient pedestrians)
    public bool Ambient;
    public int WalkEdge = -1;
    public int WalkSide;             // +1 right of the edge direction A->B, -1 left
    public int WalkDir;              // +1 towards B, -1 towards A
    public double WalkS;
    public int LastCrossedEdge = -1;

    public Vec2 Pos { get; set; }
    public Vec2 Heading { get; set; } = new(1, 0);
    public double Speed => State is PedState.Crossing or PedState.Walking ? Pace : 0;
    public double Length => 0.6;
    public double Width => 0.6;
}

public sealed class PlayerCar : IRoadUser
{
    public const double MaxForward = 26;   // ~94 km/h (a reference speed, not a hard limit)
    public CarModel Model { get; private set; } = CarModel.Sedan;
    public double Wheelbase { get; private set; }
    public double Mass { get; private set; }
    public double Inertia { get; private set; }
    public double CgToFront { get; private set; }
    public double CgToRear { get; private set; }
    public double CgHeight { get; private set; }
    public double PowerFactor { get; private set; }
    public double HandlingFactor { get; private set; }
    public double Length { get; private set; }
    public double Width { get; private set; }

    public PlayerCar() => SetModel(CarModel.Sedan);

    public void SetModel(CarModel model)
    {
        var profile = CarModels.Get(model);
        Model = model;
        Length = profile.Length;
        Width = profile.Width;
        Wheelbase = profile.Wheelbase;
        Mass = profile.Mass;
        Inertia = profile.Inertia;
        CgToFront = profile.CgToFront;
        CgToRear = profile.CgToRear;
        CgHeight = profile.CgHeight;
        PowerFactor = profile.PowerFactor;
        HandlingFactor = profile.HandlingFactor;
    }

    public Vec2 Pos { get; set; }
    public double Angle;
    /// <summary>Forward speed (body frame). Setting it removes any sideways slide and spin.</summary>
    public double Speed { get => U; set { U = value; V = 0; R = 0; } }
    public double U, V, R;               // body-frame forward and rightward velocity (m/s), yaw rate (rad/s)
    public double Throttle, BrakePedal;  // pedal positions 0..1 (keyboard input is ramped onto them)
    public int Gear = 1;                 // -1 reverse, 1..5
    public double Rpm = 850, ShiftTimer;
    public double LongAcc, LatAcc;       // for the body's pitch and roll in the renderer, m/s²
    public double Slip;                  // tyre slip 0..1 (squeal)
    public Vec2 Velocity => Heading * U + Heading.Right * V;
    public double Steer;
    public int Signal;       // -1 left, +1 right, 0 none
    public bool Belt;
    public bool Braking;
    public bool Lights;                  // dipped headlights
    public readonly Damage Damage = new();
    /// <summary>Too badly damaged to drive on.</summary>
    public bool Disabled => Damage.Total >= 1;
    public Vec2 Heading => Vec2.FromAngle(Angle);
}

[Flags]
public enum InputKeys
{
    None = 0, Up = 1, Down = 2, Left = 4, Right = 8, Brake = 16,
    SignalLeft = 32, SignalRight = 64, Horn = 128, Seatbelt = 256, Lights = 512,
    /// <summary>The driver's head is turned left / right (cockpit view), and the view is the driver's seat.</summary>
    LookLeft = 1024, LookRight = 2048, Cockpit = 4096
}

public enum Severity { Pass = 0, Info = 1, Minor = 2, Serious = 3, Eliminatory = 4 }

public sealed record DriveEvent(double Time, Severity Severity, string Code, string Title, string Detail, string LessonId);
