namespace ElDriving.Sim;

public enum VehicleKind { Car = 0, Truck = 1, Ambulance = 2, Parked = 3, Bus = 4, Taxi = 5, Scooter = 6, Van = 7, Tractor = 8, Cart = 9, Motorcycle = 10, Police = 11, Bicycle = 12 }
/// <summary>What the learner can drive. Traffic cars use the first four, traffic motorcycles the two-wheelers; the renderers rely on the numbers.</summary>
public enum CarModel { Sedan, Hatchback, Suv, Pickup, Van, Truck, Minibus, Motorcycle, Scooter, SportBike, AdventureBike, Cruiser, HeavyTruck, CityBus, SportsCar }

/// <summary>How the gears are changed: by the vehicle, by the driver, or by the driver with a clutch that can stall the engine.</summary>
public enum Transmission { Automatic, Manual, Clutch }

public sealed record CarModelProfile(
    string Name, double Length, double Width, double Wheelbase, double Mass, double Inertia,
    double CgToFront, double CgToRear, double CgHeight, double PowerFactor, double HandlingFactor)
{
    /// <summary>Licence category needed to drive it.</summary>
    public string Licence { get; init; } = "B";
    /// <summary>Full braking on dry asphalt as a share of what a car reaches (a heavy load stops less sharply).</summary>
    public double BrakeFactor { get; init; } = 1;
    /// <summary>Share of the braking done by the front wheels.</summary>
    public double FrontBrake { get; init; } = 0.65;
    /// <summary>Time for the brakes to follow the pedal, s: air has to fill the chambers of a lorry's brakes.</summary>
    public double BrakeLag { get; init; } = 0.06;
    /// <summary>How much heat the brakes take before they fade, J per K and kg of vehicle.</summary>
    public double BrakeHeat { get; init; } = 9;
    /// <summary>Compressed-air brakes: pumping the pedal empties the tanks.</summary>
    public bool AirBrakes { get; init; }
    /// <summary>A retarder (or exhaust brake) that slows the vehicle without using the wheel brakes.</summary>
    public bool Retarder { get; init; }
    /// <summary>Anti-lock brakes, and stability and traction control.</summary>
    public bool Abs { get; init; } = true;
    public bool Esc { get; init; } = true;

    /// <summary>Peak engine torque (N·m), and where in the rev range it comes (share of the red line).</summary>
    public double Torque { get; init; } = 170;
    public double TorqueAt { get; init; } = 0.6;
    public double IdleRpm { get; init; } = 850;
    public double RedlineRpm { get; init; } = 6000;
    /// <summary>Speed (m/s) each forward gear reaches at the red line, from first gear up.</summary>
    public double[] Gears { get; init; } = [13, 23, 34, 46, 58];
    /// <summary>Time a gear change interrupts the pull, s.</summary>
    public double ShiftTime { get; init; } = 0.3;
    /// <summary>Belt drive (scooters): no gears at all; Power in watts.</summary>
    public bool Cvt { get; init; }
    public double Power { get; init; }
    /// <summary>Share of the pull on the front wheels: 1 front-, 0 rear-, 0.5 four-wheel drive.</summary>
    public double DriveFront { get; init; } = 1;

    /// <summary>Air resistance, N per (m/s)².</summary>
    public double Drag { get; init; } = 0.40;
    /// <summary>How much a side wind pushes it, against a car (a tall flat side, or a light machine).</summary>
    public double WindFactor { get; init; } = 1;
    /// <summary>Speed at which the tyres start to float on standing water, km/h (higher for hard or narrow tyres).</summary>
    public double AquaKmh { get; init; } = 80;
    /// <summary>Grip of its tyres against a car's: the hard rubber of a lorry holds less.</summary>
    public double TyreGrip { get; init; } = 1;
    /// <summary>Grip on sand against a car's road tyres.</summary>
    public double SandGrip { get; init; } = 1;

    /// <summary>Full steering lock, rad, and how fast the driver can turn the road wheels, rad/s.</summary>
    public double MaxSteer { get; init; } = 0.6;
    public double SteerRate { get; init; } = 1.9;
    /// <summary>The hardest cornering the steering keys ask for, m/s² (a wheel or a stick can ask for a little more).</summary>
    public double MaxLat { get; init; } = 7;
    /// <summary>Two-wheelers: the furthest lean, rad, and how quickly the machine leans.</summary>
    public double MaxLean { get; init; } = 0.75;
    public double LeanRate { get; init; } = 4;

    /// <summary>Fastest speed backwards, m/s (a motorcycle is only walked back).</summary>
    public double ReverseTop { get; init; } = 4.5;
    /// <summary>Highest speed allowed for this class of vehicle outside towns (Décret 2-10-420, art. 17), km/h.</summary>
    public int OpenRoadLimit { get; init; } = 100;
    /// <summary>...and on the motorway (art. 18), km/h.</summary>
    public int MotorwayLimit { get; init; } = 120;
    /// <summary>Over 3.5 t: lower limits, gentler cornering, and no car-sized parking space to end the trip in.</summary>
    public bool Heavy { get; init; }
    /// <summary>Carries passengers, some of them standing: the examiner wants smooth driving.</summary>
    public bool Passengers { get; init; }
    /// <summary>A helmet instead of a seat belt.</summary>
    public bool TwoWheeler { get; init; }
}

public static class CarModels
{
    /// <summary>The two-wheelers seen in traffic besides the small scooters.</summary>
    public static readonly CarModel[] Motorcycles = [CarModel.Motorcycle, CarModel.SportBike, CarModel.AdventureBike, CarModel.Cruiser];

    private static readonly CarModelProfile[] All = Enum.GetValues<CarModel>().Select(Build).ToArray();
    public static CarModelProfile Get(CarModel model) => All[(int)model];

    private static CarModelProfile Build(CarModel model) => model switch
    {
        CarModel.Sedan => new("Sedan", 4.55, 1.80, 2.70, 1420, 2350, 1.18, 1.52, 0.55, 1.0, 1.0),
        CarModel.Hatchback => new("Hatchback", 4.05, 1.75, 2.55, 1120, 1650, 1.05, 1.50, 0.52, 1.05, 1.0)
            { Torque = 125, SteerRate = 2.0 },
        CarModel.Suv => new("SUV", 4.68, 1.92, 2.80, 1880, 3800, 1.22, 1.58, 0.72, 0.92, 1.2)
            { Torque = 260, TorqueAt = 0.5, RedlineRpm = 4800, Gears = [10.5, 18.5, 28, 39, 51], DriveFront = 0.5, Drag = 0.52, WindFactor = 1.2, SandGrip = 1.15, MaxLat = 6.3, SteerRate = 1.7, AquaKmh = 78 },
        CarModel.Pickup => new("Pickup", 5.25, 1.95, 3.10, 2120, 4900, 1.35, 1.75, 0.78, 0.82, 1.3)
            { Torque = 290, TorqueAt = 0.5, IdleRpm = 750, RedlineRpm = 4300, Gears = [8.5, 15.5, 24, 34, 46], DriveFront = 0, Drag = 0.62, WindFactor = 1.2, SandGrip = 1.2, MaxLat = 6, SteerRate = 1.6, ShiftTime = 0.35 },
        CarModel.Van => new("Van", 5.20, 2.00, 3.12, 2300, 5950, 1.40, 1.72, 0.90, 0.80, 1.5)
            { BrakeFactor = 0.92, Torque = 270, TorqueAt = 0.5, IdleRpm = 750, RedlineRpm = 4300, Gears = [8.5, 15.5, 24, 34, 45], Drag = 0.75, WindFactor = 1.9, MaxLat = 5.5, SteerRate = 1.5, ShiftTime = 0.35 },
        // A rigid lorry of the 3.5-12 t class, part loaded.
        CarModel.Truck => new("Truck", 7.50, 2.40, 4.30, 7500, 38750, 1.95, 2.35, 1.30, 0.62, 4.6)
            { TyreGrip = 0.82, Licence = "C", BrakeFactor = 0.72, BrakeLag = 0.22, BrakeHeat = 5, AirBrakes = true, Retarder = true, Torque = 520, TorqueAt = 0.55, IdleRpm = 600, RedlineRpm = 2700,
              Gears = [5, 8.5, 13, 19, 26, 31], ShiftTime = 0.55, DriveFront = 0, Drag = 3.0, WindFactor = 1.8, AquaKmh = 115, MaxSteer = 0.75, SteerRate = 0.95, MaxLat = 4, ReverseTop = 3,
              OpenRoadLimit = 90, MotorwayLimit = 100, Heavy = true },
        // Over 12 t, loaded: eight gears, and brakes that must be spared on the way down.
        CarModel.HeavyTruck => new("Heavy truck", 9.60, 2.50, 6.20, 16000, 150000, 3.50, 2.70, 1.60, 0.5, 9.5)
            { TyreGrip = 0.8, Licence = "C", BrakeFactor = 0.66, FrontBrake = 0.5, BrakeLag = 0.3, BrakeHeat = 4, AirBrakes = true, Retarder = true, Torque = 950, TorqueAt = 0.55, IdleRpm = 550, RedlineRpm = 2300,
              Gears = [3.8, 5.8, 8.4, 11.8, 16, 21, 26, 30.5], ShiftTime = 0.65, DriveFront = 0, Drag = 3.6, WindFactor = 1.6, AquaKmh = 120, MaxSteer = 0.78, SteerRate = 0.75, MaxLat = 3.4, ReverseTop = 2.5,
              OpenRoadLimit = 90, MotorwayLimit = 100, Heavy = true },
        // Public transport of 3.5-10 t.
        CarModel.Minibus => new("Minibus", 8.00, 2.40, 4.20, 7000, 40700, 1.90, 2.30, 1.15, 0.66, 4.4)
            { TyreGrip = 0.85, Licence = "D", BrakeFactor = 0.75, BrakeLag = 0.18, BrakeHeat = 5, AirBrakes = true, Retarder = true, Torque = 520, TorqueAt = 0.55, IdleRpm = 600, RedlineRpm = 2800,
              Gears = [5, 8.5, 13, 19, 26, 31], ShiftTime = 0.5, DriveFront = 0, Drag = 2.6, WindFactor = 1.9, AquaKmh = 110, MaxSteer = 0.75, SteerRate = 1.0, MaxLat = 4, ReverseTop = 3,
              OpenRoadLimit = 90, MotorwayLimit = 100, Heavy = true, Passengers = true },
        // A city bus: the engine behind, the driver ahead of the front wheels.
        CarModel.CityBus => new("City bus", 10.50, 2.50, 5.50, 12500, 118000, 3.15, 2.35, 1.25, 0.55, 8.0)
            { TyreGrip = 0.82, Licence = "D", BrakeFactor = 0.7, FrontBrake = 0.5, BrakeLag = 0.24, BrakeHeat = 4.5, AirBrakes = true, Retarder = true, Torque = 850, TorqueAt = 0.5, IdleRpm = 600, RedlineRpm = 2500,
              Gears = [5, 8.5, 13, 18.5, 25, 30], ShiftTime = 0.45, DriveFront = 0, Drag = 3.2, WindFactor = 1.8, AquaKmh = 115, MaxSteer = 0.82, SteerRate = 0.85, MaxLat = 3.4, ReverseTop = 2.5,
              OpenRoadLimit = 90, MotorwayLimit = 100, Heavy = true, Passengers = true },
        // A rear-driven coupé: a strong engine, wide soft tyres, low and stiff. The tail slides if provoked.
        // A mid-engined supercar: the engine behind the seats puts most of the weight on the driven rear wheels; twin turbos, seven gears.
        CarModel.SportsCar => new("Sports car", 4.54, 1.93, 2.67, 1500, 2050, 1.55, 1.12, 0.42, 2.4, 1.0)
            { TyreGrip = 1.15, BrakeFactor = 1.2, FrontBrake = 0.6, BrakeHeat = 13, Torque = 720, TorqueAt = 0.7, IdleRpm = 1000, RedlineRpm = 8200, Gears = [17, 27, 37, 48, 59, 72, 88], ShiftTime = 0.12,
              DriveFront = 0, Drag = 0.36, WindFactor = 0.85, AquaKmh = 72, SandGrip = 0.65, MaxLat = 9, SteerRate = 2.4, MaxSteer = 0.55 },
        // Mass and inertia include the rider.
        CarModel.Motorcycle => new("Motorcycle", 2.10, 0.80, 1.40, 260, 60, 0.67, 0.73, 0.60, 1.8, 0.3)
            { Licence = "A", FrontBrake = 0.7, Torque = 40, TorqueAt = 0.7, IdleRpm = 1200, RedlineRpm = 9500, Gears = [17, 25, 33, 40, 47, 54], ShiftTime = 0.16, DriveFront = 0, Drag = 0.30,
              WindFactor = 1.4, AquaKmh = 95, SandGrip = 0.85, MaxLean = 0.78, LeanRate = 4.2, SteerRate = 2.4, ReverseTop = 1.2, TwoWheeler = true },
        CarModel.Scooter => new("Scooter", 1.90, 0.75, 1.30, 205, 42, 0.72, 0.58, 0.58, 1.2, 0.24)
            { Licence = "A1", BrakeFactor = 0.85, FrontBrake = 0.55, Abs = false, Esc = false, Cvt = true, Power = 8800, IdleRpm = 1600, RedlineRpm = 9000, Gears = [28], ShiftTime = 0, DriveFront = 0,
              Drag = 0.34, WindFactor = 1.6, AquaKmh = 90, SandGrip = 0.8, MaxLean = 0.66, LeanRate = 4.6, SteerRate = 2.6, ReverseTop = 1.2, TwoWheeler = true },
        CarModel.SportBike => new("Sport bike", 2.05, 0.75, 1.40, 275, 62, 0.66, 0.74, 0.60, 2.2, 0.34)
            { TyreGrip = 1.12, Licence = "A", FrontBrake = 0.74, Torque = 62, TorqueAt = 0.78, IdleRpm = 1300, RedlineRpm = 12000, Gears = [25, 34, 42, 50, 57, 64], ShiftTime = 0.1, DriveFront = 0, Drag = 0.22,
              WindFactor = 1.2, AquaKmh = 90, SandGrip = 0.72, MaxLean = 0.80, LeanRate = 5, SteerRate = 2.2, MaxSteer = 0.48, ReverseTop = 1.2, TwoWheeler = true },
        CarModel.AdventureBike => new("Adventure bike", 2.25, 0.92, 1.55, 330, 88, 0.76, 0.79, 0.68, 1.9, 0.36)
            { Licence = "A", FrontBrake = 0.68, Torque = 78, TorqueAt = 0.6, IdleRpm = 1150, RedlineRpm = 8500, Gears = [19, 28, 36, 44, 51, 58], ShiftTime = 0.16, DriveFront = 0, Drag = 0.42,
              WindFactor = 1.6, AquaKmh = 95, SandGrip = 1.1, MaxLean = 0.75, LeanRate = 3.6, SteerRate = 2.2, ReverseTop = 1.2, TwoWheeler = true },
        CarModel.Cruiser => new("Cruiser", 2.38, 0.92, 1.65, 385, 115, 0.88, 0.77, 0.52, 1.5, 0.42)
            { Licence = "A", FrontBrake = 0.58, Torque = 75, TorqueAt = 0.5, IdleRpm = 950, RedlineRpm = 6500, Gears = [17, 25, 33, 41, 49], ShiftTime = 0.24, DriveFront = 0, Drag = 0.45,
              WindFactor = 1.1, AquaKmh = 85, SandGrip = 0.8, MaxLean = 0.58, LeanRate = 3, SteerRate = 1.9, ReverseTop = 1.2, TwoWheeler = true },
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
    /// <summary>Height and slope of the road under it, and where they were measured (see Simulation.BuildFrame).</summary>
    internal double GroundZ, GroundSlope;
    internal Vec2 GroundAt = new(double.NaN, 0);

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
    public bool Lightbar;            // police: blue lights on, telling the learner to pull over (no right of way)
    public bool Stationed;           // police: standing beside the road at a checkpoint
    public double Owed;              // time since this driver last looked around, s (see Simulation.UpdateVehicles)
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

    // grand taxis, toll plazas and carts (Simulation.Roadside.cs)
    /// <summary>A grand taxi (shared long-distance taxi): it stops wherever someone waves, often without warning.</summary>
    public bool Grand;
    /// <summary>The person waving at the roadside that a grand taxi is pulling up for.</summary>
    public Pedestrian? Fare;
    public int TollEdge = -1, TollLane = -1;
    public double TollWait;
    public bool TollPaid, TollBadge;
    /// <summary>Scenario: the path distance at which a grand taxi pulls up for its fare.</summary>
    public double FareAt = double.NaN;
    /// <summary>A cart turning off the road into a field track, across the oncoming lane.</summary>
    public bool CartTurning;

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
    /// <summary>Height of the ground under the feet, and where it was measured (see Simulation.BuildFrame).</summary>
    internal double GroundZ;
    internal Vec2 GroundAt = new(double.NaN, 0);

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
    public double Gait;              // how fast they are moving right now, m/s
    public double Aside, AsideTo;    // stepping round others on the pavement, m away from the road
    public double NextLookAt;        // when to look at who is in the way again
    public bool Leaving;             // has crossed and walks on along the pavement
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
    public CarModelProfile Profile { get; private set; } = null!;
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
        Profile = profile;
        Rpm = profile.IdleRpm;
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
    public double RearBrake;             // a motorcycle's foot brake, 0..1
    public double BrakeForce;            // what the brakes apply now: follows the pedal, late on air brakes
    public Transmission Transmission = Transmission.Automatic;
    public int Gear = 1;                 // -1 reverse, 0 neutral, 1.. forward
    public double ClutchPedal;           // 0 engaged .. 1 pressed
    public double Rpm = 850, ShiftTimer;
    public bool Stalled;                 // the engine has been stalled (clutch let up without enough throttle)
    public double GrindAt = -99;         // a gear refused because the clutch was not pressed
    public bool Retarder;                // slowing on the retarder
    public double Air = 8.5;             // brake air pressure, bar
    public double BrakeTemp = 40;        // °C
    public double BrakeFade => 0.6 * MathUtil.Clamp((BrakeTemp - 270) / 280, 0, 1);
    public bool AbsActive, EscActive;
    public double AbsAt = -99, EscAt = -99;   // when they last cut in (the warning lights stay on a moment)
    public double Lean, LeanVel;         // a two-wheeler's lean, rad (positive to the right), and its rate
    public double BarSteer;              // a two-wheeler's handlebars at walking pace, rad
    public double FallenTimer;           // the motorcycle is on its side, s left
    public bool Fallen => FallenTimer > 0;
    public double Water, Sand;           // standing water and loose sand under the wheels, 0..1
    public bool Aquaplaning;
    public double LongAcc, LatAcc;       // for the body's pitch and roll in the renderer, m/s²
    public double Slip;                  // tyre slip 0..1 (squeal)
    public Vec2 Velocity => Heading * U + Heading.Right * V;
    public double Steer;
    public int Signal;       // -1 left, +1 right, 0 none
    public bool Belt;                    // seat belt fastened (on a motorcycle: helmet on)
    public bool Braking;
    public bool Lights;                  // dipped headlights
    public bool MainBeam;                // main beam (only with the headlights on)
    public bool Hazard;                  // hazard warning lights
    public bool Flash;                   // flashing the headlights (main beam while the key is held)
    public bool FogLamps;                // front and rear fog lamps
    public bool EngineFailed;            // broken down: the engine will not run until it is repaired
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
    LookLeft = 1024, LookRight = 2048, Cockpit = 4096,
    ShiftUp = 8192, ShiftDown = 16384, Clutch = 32768, Retarder = 65536,
    /// <summary>Main beam on / off (switches the headlights on too), and the hazard warning lights.</summary>
    Beam = 131072, Hazard = 262144,
    /// <summary>A flash of the headlights (held), the fog lamps on / off, and the warning triangle set down / picked up.</summary>
    Flash = 524288, Fog = 1048576, Triangle = 2097152,
    /// <summary>A glance at the interior mirror, the left door mirror, the right door mirror (also worked out from
    /// <see cref="DriveAxes.LookYaw"/> and <see cref="DriveAxes.LookPitch"/>, see Simulation.Observation.cs).</summary>
    MirrorInterior = 4194304, MirrorLeft = 8388608, MirrorRight = 16777216
}

/// <summary>Analog controls (a gamepad's stick and triggers): steering -1..1, pedals 0..1. Zero means "use the keys".</summary>
/// <remarks>LookYaw and LookPitch: where the driver's head points in the driver's seat, rad (yaw positive to the right,
/// pitch positive upwards, 0 straight ahead); the examiner reads the mirror and shoulder checks from them.
/// Clutch: the clutch pedal of a steering wheel set, 0 up .. 1 floored (null: the clutch key works it).
/// Gear: where an H-pattern shifter is, -1 reverse, 0 neutral (null: no shifter, the change up / down keys).</remarks>
public readonly record struct DriveAxes(double Steer, double Throttle, double Brake, double LookYaw = 0, double LookPitch = 0,
    double? Clutch = null, int? Gear = null);

public enum Severity { Pass = 0, Info = 1, Minor = 2, Serious = 3, Eliminatory = 4 }

public sealed record DriveEvent(double Time, Severity Severity, string Code, string Title, string Detail, string LessonId);
