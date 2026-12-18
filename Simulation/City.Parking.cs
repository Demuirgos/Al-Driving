namespace ElDriving.Sim;

/// <summary>A marked bay in a car park. The car faces <see cref="Angle"/> when driven in nose first.</summary>
public sealed record Bay(double X, double Y, double Angle, int Index, bool WallRow)
{
    public const double Width = 2.6, Length = 5.0;
    public Vec2 Pos => new(X, Y);
}

/// <summary>
/// A surface car park filling the inside of a town block, behind a low wall, entered by a driveway across
/// the pavement from one of the block's streets. Rows of bays face aisles 7 m wide.
/// </summary>
public sealed class ParkingLot
{
    public int CI, CJ;
    public Vec2 Origin;            // corner of the lot on the entrance side
    public Vec2 U, V;              // along the entrance side, and into the lot
    public double LU, LV;          // size along U and V
    public double GateU;           // the driveway's centre along U
    public const double GateHalf = 3.4, Wall = 0.3;
    public double Sidewalk;        // width of the pavement the driveway crosses
    public int EntranceEdge;
    public readonly List<Bay> Bays = new();

    public (double u, double v) Local(Vec2 p) { var d = p - Origin; return (Vec2.Dot(d, U), Vec2.Dot(d, V)); }
    public Vec2 World(double u, double v) => Origin + U * u + V * v;
    public Vec2 Gate => World(GateU, 0);
}

public sealed partial class City
{
    private readonly Dictionary<long, ParkingLot?> _lots = new();
    /// <summary>Bays kept free (the learner's parking task): lot key and bay index.</summary>
    private readonly HashSet<(long lot, int bay)> _reservedBays = new();
    /// <summary>Kerb spaces kept free for parallel parking: edge, side, distance along the edge.</summary>
    private readonly List<(int edge, int side, double s)> _reservedKerb = new();

    /// <summary>The car park in block (ci, cj), if there is one.</summary>
    public ParkingLot? LotAt(int ci, int cj)
    {
        if (InGrownSquare(ci, cj) && InGrownSquare(ci + 1, cj + 1)) return null;
        long k = Key(ci, cj);
        if (_lots.TryGetValue(k, out var lot)) return lot;
        lot = MakeLot(ci, cj);
        _lots[k] = lot;
        return lot;
    }

    private ParkingLot? MakeLot(int ci, int cj)
    {
        if (!(IsUrban(ci, cj) && IsUrban(ci + 1, cj) && IsUrban(ci, cj + 1) && IsUrban(ci + 1, cj + 1))) return null;
        var set = UrbanAt(ci, cj);
        if (set is Settlement.None or Settlement.Village || FeatureAt(ci, cj).feature != CellFeature.None) return null;
        if (Course != null ? Course.Lot != (ci, cj) : R(ci, cj, 97, 0) > (set == Settlement.Big ? 0.06 : 0.08)) return null;
        // Entrance from a quiet street (not a boulevard), checked in a block-dependent order.
        var sides = new (int i, int j, int dir, int side)[] { (ci, cj, 0, 0), (ci, cj + 1, 0, 1), (ci, cj, 1, 2), (ci + 1, cj, 1, 3) };
        int start = (int)(H(ci, cj, 98, 0) % 4);
        int chosen = -1;
        for (int k = 0; k < 4 && chosen < 0; k++)
        {
            var s = sides[(start + k) % 4];
            if (EdgeCat(s.i, s.j, s.dir) is Cat.Street or Cat.TownMain) chosen = (start + k) % 4;
        }
        if (chosen < 0) return null;

        var p = NodePos(ci, cj);
        double l = Inset(ci, cj, 1), r = Inset(ci + 1, cj, 1), t = Inset(ci, cj, 0), b = Inset(ci, cj + 1, 0);
        double x0 = p.X + l, y0 = p.Y + t, x1 = p.X + Block - r, y1 = p.Y + Block - b;
        var lot = new ParkingLot { CI = ci, CJ = cj, Sidewalk = Sidewalk };
        var e = sides[chosen];
        lot.EntranceEdge = EdgeIdOf(e.i, e.j, e.dir);
        switch (chosen)
        {
            case 0: lot.Origin = new(x0, y0); lot.U = new(1, 0); lot.V = new(0, 1); lot.LU = x1 - x0; lot.LV = y1 - y0; break;  // top side
            case 1: lot.Origin = new(x1, y1); lot.U = new(-1, 0); lot.V = new(0, -1); lot.LU = x1 - x0; lot.LV = y1 - y0; break; // bottom
            case 2: lot.Origin = new(x0, y1); lot.U = new(0, -1); lot.V = new(1, 0); lot.LU = y1 - y0; lot.LV = x1 - x0; break; // left
            default: lot.Origin = new(x1, y0); lot.U = new(0, 1); lot.V = new(-1, 0); lot.LU = y1 - y0; lot.LV = x1 - x0; break; // right
        }
        if (lot.LU < 30 || lot.LV < 24) return null;
        lot.GateU = lot.LU / 2;
        lot.Sidewalk = EdgeCat(e.i, e.j, e.dir) == Cat.Boulevard ? 4.0 : Sidewalk;

        // Rows of bays: one along the entrance wall, double rows between aisles, one along the far wall.
        const double aisle = 7.0, margin = 6.5, edge = ParkingLot.Wall + 0.1;
        var rows = new List<(double v, int facing, bool wall)> { (edge, -1, true) };
        double v = edge + Bay.Length;
        while (true)
        {
            v += aisle;
            double rem = lot.LV - edge - v;
            if (rem >= 2 * Bay.Length + aisle + Bay.Length) { rows.Add((v, 1, false)); rows.Add((v + Bay.Length, -1, false)); v += 2 * Bay.Length; }
            else { if (rem >= Bay.Length) rows.Add((lot.LV - edge - Bay.Length, 1, true)); break; }
        }
        int perRow = (int)Math.Floor((lot.LU - 2 * margin) / Bay.Width);
        double u0 = (lot.LU - perRow * Bay.Width) / 2;
        int idx = 0;
        for (int ri = 0; ri < rows.Count; ri++)
        {
            var (rv, facing, wall) = rows[ri];
            for (int k = 0; k < perRow; k++)
            {
                double u = u0 + (k + 0.5) * Bay.Width;
                if (ri == 0 && Math.Abs(u - lot.GateU) < ParkingLot.GateHalf + 1.6) { idx++; continue; }
                var c = lot.World(u, rv + Bay.Length / 2);
                lot.Bays.Add(new Bay(c.X, c.Y, (lot.V * facing).Angle, idx++, wall));
            }
        }
        return lot;
    }

    /// <summary>Is a bay taken by a parked car (deterministic, unless kept free for the learner)?</summary>
    public bool BayOccupied(ParkingLot lot, Bay bay)
        => !_reservedBays.Contains((Key(lot.CI, lot.CJ), bay.Index)) && R(lot.CI, lot.CJ, bay.Index, 99) < 0.6;

    public void ReserveBay(ParkingLot lot, Bay bay) => _reservedBays.Add((Key(lot.CI, lot.CJ), bay.Index));

    /// <summary>Keeps a kerb space free (with cars parked just before and after it) for a parallel-parking task.</summary>
    public void ReserveKerb(int edge, int side, double s) => _reservedKerb.Add((edge, side, s));

    /// <summary>Where a point falls in or around the car park of its block: the lot, its driveway, or its wall.</summary>
    private Surface? LotSurface(Vec2 p, Surface current)
    {
        var lot = LotAt((int)Math.Floor(p.X / Block), (int)Math.Floor(p.Y / Block));
        if (lot == null) return null;
        var (u, v) = lot.Local(p);
        if (u < 0 || u > lot.LU) return null;
        bool atGate = Math.Abs(u - lot.GateU) <= ParkingLot.GateHalf;
        if (v >= 0 && v <= lot.LV)
        {
            bool nearWall = v < ParkingLot.Wall || v > lot.LV - ParkingLot.Wall || u < ParkingLot.Wall || u > lot.LU - ParkingLot.Wall;
            return nearWall && !(atGate && v < ParkingLot.Wall) ? Surface.Building : Surface.Lot;
        }
        // The driveway: a lowered kerb across the pavement.
        if (current == Surface.Sidewalk && atGate && v < 0 && v >= -(lot.Sidewalk + 0.4)) return Surface.Lot;
        return null;
    }

    private void GenerateLotCars(int ci, int cj, RegionContent rc)
    {
        var lot = LotAt(ci, cj);
        if (lot == null) return;
        rc.Lots.Add(lot);
        foreach (var bay in lot.Bays)
        {
            if (!BayOccupied(lot, bay)) continue;
            // Most drivers park nose in; some reverse in. A little off-centre, as people park.
            bool reversed = R(ci, cj, bay.Index, 100) < 0.3;
            double ang = bay.Angle + (reversed ? Math.PI : 0) + (R(ci, cj, bay.Index, 101) - 0.5) * 0.06;
            var off = Vec2.FromAngle(bay.Angle).Right * ((R(ci, cj, bay.Index, 102) - 0.5) * 0.3);
            rc.Parked.Add(new ParkedCar(bay.X + off.X, bay.Y + off.Y, MathUtil.WrapAngle(ang), (int)(H(ci, cj, bay.Index, 103) % 8), -1, 0));
        }
    }

    /// <summary>Reserved kerb spaces on an edge's side: the generator leaves the gap and parks a car at each end.</summary>
    private List<double> KerbReservations(int edge, int side)
    {
        var l = new List<double>();
        foreach (var r in _reservedKerb) if (r.edge == edge && r.side == side) l.Add(r.s);
        return l;
    }

    /// <summary>Car parks in a rectangle of blocks.</summary>
    public IEnumerable<ParkingLot> LotsIn(int i0, int j0, int i1, int j1)
    {
        for (int j = j0; j <= j1; j++)
            for (int i = i0; i <= i1; i++)
                if (LotAt(i, j) is { } lot) yield return lot;
    }
}
