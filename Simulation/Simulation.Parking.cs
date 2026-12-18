namespace ElDriving.Sim;

public enum ParkKind { None, Bay, Parallel }

/// <summary>
/// The parking task at the end of the trip: a marked bay in a car park (rangement en bataille) or a space at
/// the kerb between two parked cars (créneau). The examiner judges position, angle, number of manoeuvres,
/// signalling, and finishes the drive once the handbrake is on.
/// </summary>
public sealed partial class Simulation
{
    public ParkKind ParkTask { get; private set; }
    public Vec2 ParkPos { get; private set; }
    public double ParkAngle { get; private set; }
    public double ParkLength { get; private set; }
    public double ParkWidth { get; private set; }
    /// <summary>The destination edge must be entered from this node (-1: either): a kerb space is on the right-hand side.</summary>
    private int _destEntry = -1;
    private ParkingLot? _parkLot;
    private bool _parkPhase, _parkSignalled;
    private int _parkDirChanges, _parkLastDir;
    private double _parkStill;
    private InputKeys _keys;

    public bool InCarPark => Nav.Surface == Surface.Lot;

    private void SetupParking(Edge dest, int i0, int j0, int i1, int j1)
    {
        int mode = Config.Parking;
        if (mode == 0) return;
        if (mode == 3) mode = _rng.Next(2) == 0 ? 1 : 2;
        if (mode == 1 && TrySetupBay(dest, i0, j0, i1, j1)) return;
        if (TrySetupParallel(dest, i0, j0, i1, j1)) return;
        TrySetupBay(dest, i0, j0, i1, j1);
    }

    private bool TrySetupBay(Edge dest, int i0, int j0, int i1, int j1)
    {
        var mid = (City.Nodes[dest.A].Pos + City.Nodes[dest.B].Pos) * 0.5;
        var lots = City.LotsIn(i0, j0, i1, j1).OrderBy(l => Vec2.Dist(l.Gate, mid)).Take(3).ToList();
        if (lots.Count == 0) return false;
        var lot = lots[_rng.Next(lots.Count)];
        // A bay between two parked cars, away from the entrance: the usual test.
        bool Taken(Bay b) => City.BayOccupied(lot, b);
        Bay? Neighbour(Bay b, int d) => lot.Bays.FirstOrDefault(o => o.Index == b.Index + d && Math.Abs(o.Angle - b.Angle) < 0.01);
        var candidates = lot.Bays.Where(b => !b.WallRow || lot.Bays.Count < 30)
            .Where(b => Neighbour(b, -1) is { } l && Taken(l) && Neighbour(b, 1) is { } r && Taken(r)).ToList();
        if (candidates.Count == 0) candidates = lot.Bays.ToList();
        if (candidates.Count == 0) return false;
        var bay = candidates[_rng.Next(candidates.Count)];
        City.ReserveBay(lot, bay);
        _parkLot = lot;
        ParkTask = ParkKind.Bay;
        ParkPos = bay.Pos; ParkAngle = bay.Angle; ParkLength = Bay.Length; ParkWidth = Bay.Width;
        DestEdge = lot.EntranceEdge;
        DestPoint = bay.Pos;
        _destEntry = -1;
        return true;
    }

    private bool TrySetupParallel(Edge dest, int i0, int j0, int i1, int j1)
    {
        bool Ok(Edge e) => e.Zone == Zone.City && e.OneWay == 0 && !e.Boulevard && !e.School && e.Lanes < 2 && e.Structure == Structure.None
                           && !City.Nodes[e.A].Crossing && !City.Nodes[e.B].Crossing && !City.Nodes[e.A].Roundabout && !City.Nodes[e.B].Roundabout;
        var mid = (City.Nodes[dest.A].Pos + City.Nodes[dest.B].Pos) * 0.5;
        var e = Ok(dest) ? dest
            : StreetsIn(i0, j0, i1, j1, Ok).OrderBy(x => Vec2.Dist((City.Nodes[x.A].Pos + City.Nodes[x.B].Pos) * 0.5, mid)).FirstOrDefault();
        if (e == null) return false;
        double s = e.Length / 2;
        if (e.HasCrosswalk && Math.Abs(e.CrosswalkS - s) < 14) s = e.CrosswalkS < s ? e.CrosswalkS + 15 : e.CrosswalkS - 15;
        City.ReserveKerb(e.Id, 1, s);
        ParkTask = ParkKind.Parallel;
        ParkPos = City.Nodes[e.A].Pos + e.Dir * s + e.Dir.Right * e.ParkLat;
        ParkAngle = e.Dir.Angle;
        ParkLength = 6.6; ParkWidth = 2.1;
        DestEdge = e.Id;
        DestPoint = ParkPos;
        _destEntry = e.A;   // arrive travelling A -> B, so the space is on the right
        return true;
    }

    /// <summary>Is the player close to the space (where the pavement may be used, half on the kerb, as everyone parks)?</summary>
    private bool NearParkingSpace => ParkTask == ParkKind.Parallel && Waypoints.Count == 0 && Vec2.Dist(Player.Pos, ParkPos) < 9;

    private void CheckParking(double dt)
    {
        if (Waypoints.Count > 0 || Finished) return;
        double dist = Vec2.Dist(Player.Pos, ParkPos);
        if (!_parkPhase && dist < 45) _parkPhase = true;
        if (!_parkPhase) return;
        int dir = Player.U > 0.3 ? 1 : Player.U < -0.3 ? -1 : 0;
        if (dir != 0 && _parkLastDir != 0 && dir != _parkLastDir && dist < 16) _parkDirChanges++;
        if (dir != 0) _parkLastDir = dir;
        if (Player.Signal != 0 && dist < 45) _parkSignalled = true;
        bool still = Math.Abs(Player.U) < 0.1;
        if (still && dist < 3) _parkStill += dt; else _parkStill = 0;
        if (still && dist < 2.6 && (_keys & InputKeys.Brake) != 0) FinishParking();
    }

    private void FinishParking()
    {
        var fwd = Vec2.FromAngle(ParkAngle); var right = fwd.Right;
        var h = Player.Heading; var r = h.Right;
        bool inside = true;
        foreach (var (fx, fy) in new[] { (1, 1), (1, -1), (-1, 1), (-1, -1) })
        {
            var c = Player.Pos + h * (fx * Player.Length / 2) + r * (fy * Player.Width / 2) - ParkPos;
            if (Math.Abs(Vec2.Dot(c, fwd)) > ParkLength / 2 + 0.15 || Math.Abs(Vec2.Dot(c, right)) > ParkWidth / 2 + 0.15) inside = false;
        }
        double rel = MathUtil.WrapAngle(Player.Angle - ParkAngle);
        bool reversedIn = ParkTask == ParkKind.Bay && Math.Abs(rel) > Math.PI / 2;
        double angErr = ParkTask == ParkKind.Bay ? Math.Min(Math.Abs(rel), Math.PI - Math.Abs(rel)) : Math.Abs(rel);
        double latErr = Math.Abs(Vec2.Dot(Player.Pos - ParkPos, right));
        int maxMoves = ParkTask == ParkKind.Bay ? 4 : 6;
        bool clean = true;

        if (ParkTask == ParkKind.Bay)
        {
            if (!inside) { clean = false; Fault("park-lines", Severity.Minor, "Over the lines of the bay", "Park within the marked bay so the cars either side can open their doors and the aisle stays clear.", "basics", 60); }
            if (angErr > 0.14) { clean = false; Fault("park-angle", Severity.Minor, "Not straight in the bay", "Straighten up before you stop: line the car up with the bay's side lines.", "basics", 60); }
            if (reversedIn) Pass("park-reverse", "Reversed into the bay", "Reversing in means you drive out forwards, seeing the aisle: the safer way to leave a car park.", "basics");
        }
        else
        {
            if (!inside || latErr > 0.55) { clean = false; Fault("park-kerb", Severity.Minor, "Badly placed in the space", "Park parallel to the kerb, close to it and between the two cars, without touching them.", "basics", 60); }
            if (angErr > 0.12) { clean = false; Fault("park-angle", Severity.Minor, "Not parallel to the kerb", "Finish the manoeuvre with the car straight, wheels parallel to the kerb.", "basics", 60); }
        }
        if (_parkDirChanges > maxMoves) { clean = false; Fault("park-moves", Severity.Minor, "Too many manoeuvres to park", $"You changed direction {_parkDirChanges} times. Prepare your approach so a couple of moves are enough.", "basics", 60); }
        if (!_parkSignalled) Fault("park-signal", Severity.Minor, "No signal before parking", "Signal your intention before you slow down to park, so the drivers behind understand why.", "sharing", 60);
        if (clean)
            Pass("parked", ParkTask == ParkKind.Bay ? "Parked neatly in the bay" : "Parallel parking (créneau) done well",
                $"Inside the space, straight, in {Math.Max(1, _parkDirChanges + 1)} move(s). Handbrake on.", "basics");
        Finished = true;
        if (Situation == null) AddEvent(new DriveEvent(Time, Severity.Pass, "arrived", "Parked at the destination",
            $"You reached the destination and parked after {DistanceDriven:0} m in {TimeSpan.FromSeconds(Time):mm\\:ss}.", "basics"));
    }

    /// <summary>Guidance over the last metres: into the car park and the bay, or into the kerb space.</summary>
    private bool ParkingGuidance()
    {
        if (ParkTask == ParkKind.None || Waypoints.Count > 0) return false;
        double dist = Vec2.Dist(Player.Pos, ParkPos);
        bool onDest = Nav.Edge == DestEdge && Nav.InNode < 0;
        if (!(InCarPark || (onDest && Route.Count == 0) || dist < 30)) return false;
        RemainingDistance = dist;
        InstructionIcon = "park";
        if (dist < 3 && Math.Abs(Player.U) < 0.1) { Instruction = "Apply the handbrake (Space) to finish"; return true; }
        if (ParkTask == ParkKind.Bay)
        {
            if (!InCarPark && _parkLot != null)
            {
                var g = _parkLot.Gate - Player.Pos;
                double ahead = Vec2.Dot(g, Player.Heading);
                bool right = Vec2.Cross(Player.Heading, g) > 0;
                Instruction = ahead > 4 ? $"In {ahead:0} m, turn {(right ? "right" : "left")} into the car park (P)" : $"Turn {(right ? "right" : "left")} into the car park";
            }
            else Instruction = dist > 6 ? $"Park in the green bay ({dist:0} m) — nose in or reversing" : "Line up inside the bay, then stop";
        }
        else Instruction = dist > 14 ? $"Parallel park in the space on your right in {dist:0} m (signal right)" : "Reverse into the space, close to the kerb";
        return true;
    }
}
