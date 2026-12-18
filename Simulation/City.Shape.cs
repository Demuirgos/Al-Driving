namespace ElDriving.Sim;

/// <summary>What carries a road where the ground does not.</summary>
public enum Structure
{
    None = 0,
    /// <summary>Over a river.</summary>
    Bridge = 1,
    /// <summary>The raised expressway.</summary>
    Viaduct = 2,
    /// <summary>Under a hill; the way in is at the A end...</summary>
    TunnelA = 3,
    /// <summary>...or at the B end.</summary>
    TunnelB = 4
}

/// <summary>What fills a block, other than buildings.</summary>
public enum CellFeature { None = 0, Park = 1, River = 2 }

/// <summary>
/// What keeps a city from being a chessboard: quarters with street plans of their own (blocks in brick pattern, long blocks,
/// pinwheels, big parks), a river with quays and a few bridges, an expressway on a viaduct over the streets, a boulevard that
/// dives under a hill park, and an uneven outline. Like everything in <see cref="City"/>, a pure function of seed and place.
/// </summary>
public sealed partial class City
{
    /// <summary>A quarter: 4 x 4 blocks between two pairs of through streets.</summary>
    private const int QS = 4;
    /// <summary>The two roads of a grade-separated crossing: how far one rises and the other dips, m. Together 6.4 m: a lorry fits under the deck.</summary>
    public const double DeckRise = 3.9, DeckDip = 2.5;
    public const double CrossingBox = 12;
    /// <summary>Height of the quays, everywhere along a river; the water lies <see cref="WaterDrop"/> lower.</summary>
    public const double QuayZ = 7, WaterDrop = 5;
    /// <summary>How far from the node a tunnel's portal stands.</summary>
    public const double PortalS = 28;

    // ---------------------------------------------------------------- the river

    /// <summary>The column of blocks a river fills in this column of super-cells, or int.MinValue.</summary>
    private int RiverColumn(int si)
    {
        if (Course != null || Mod(si, 2) != 0 || si != 0 && R(si, 0, 101, 0) > 0.6) return int.MinValue;
        return si * SC * RS + ((H(si, 0, 102, 0) & 1) == 0 ? 9 : 14);
    }

    /// <summary>The river flows north to south through the blocks of column ci.</summary>
    public bool IsRiver(int ci) => RiverColumn(FloorDiv(ci, SC * RS)) == ci;

    /// <summary>A town street crosses the river only here and there; at the ends of the quays it always does.</summary>
    private bool BridgeRow(int i, int j)
        => Mod(j, QS) == 0 || !IsUrban(i, j - 1) || !IsUrban(i, j + 1) || !IsUrban(i + 1, j - 1) || !IsUrban(i + 1, j + 1);

    // ---------------------------------------------------------------- the expressway and the tunnel

    /// <summary>The expressway of a city: row J, from junction I0 to junction I1 (both level, with lights).</summary>
    private readonly record struct Express(int J, int I0, int I1);

    private Express? ExpressOf(int si, int sj)
    {
        if (Course != null || Grown(si, sj)) return null;
        var s = SettlementOf(si, sj);
        int i0 = s.R0i * RS, j0 = s.R0j * RS;
        return s.Kind switch
        {
            Settlement.Big => new(j0 + ((H(si, sj, 103, 0) & 1) == 0 ? 8 : 16), i0 + 4, i0 + 20),
            Settlement.Medium => new(j0 + 8, i0 + 4, i0 + 12),
            _ => null
        };
    }
    private Express? ExpressNear(int i, int j) => ExpressOf(FloorDiv(i, SC * RS), FloorDiv(j, SC * RS));

    /// <summary>The street (i, j)-(i+1, j) is a piece of the expressway.</summary>
    private bool OnExpress(int i, int j) => ExpressNear(i, j) is { } x && j == x.J && i >= x.I0 && i < x.I1;

    /// <summary>A node of the expressway between two of its level junctions: up on the viaduct.</summary>
    private bool Raised(int i, int j) => ExpressNear(i, j) is { } x && j == x.J && i > x.I0 && i < x.I1 && Mod(i, RS) != 4;

    /// <summary>The node in the middle of the tunnel of the big city (under its hill park).</summary>
    private (int i, int j)? TunnelOf(int si, int sj)
    {
        if (Course != null || SettlementOf(si, sj).Kind != Settlement.Big || ExpressOf(si, sj) is not { } x) return null;
        int i0 = si * SC * RS, j0 = sj * SC * RS;
        return (i0 + ((H(si, sj, 104, 0) & 1) == 0 ? 4 : 20), j0 + (x.J - j0 == 8 ? 18 : 6));
    }
    private (int i, int j)? TunnelNear(int i, int j) => TunnelOf(FloorDiv(i, SC * RS), FloorDiv(j, SC * RS));

    /// <summary>Nodes of the big city at the origin that are worth a detour: the middle of the tunnel, and the expressway up on its viaduct.</summary>
    public List<int> Sights()
    {
        var list = new List<int>();
        if (TunnelOf(0, 0) is { } t) list.Add(NodeId(t.i, t.j));
        if (ExpressOf(0, 0) is { } x) list.Add(NodeId((x.I0 + x.I1) / 2 + 2, x.J));
        return list;
    }

    private bool InTunnel(int i, int j, int dir) => dir == 1 && TunnelNear(i, j) is { } t && i == t.i && (j == t.j - 1 || j == t.j);

    /// <summary>The middle of a tunnel: ground above, nothing to see of the node.</summary>
    private bool Buried(int i, int j) => TunnelNear(i, j) is { } t && (i, j) == t;

    private Structure StructureOf(int i, int j, int dir, Cat cat)
    {
        if (Course != null) return Structure.None;
        if (cat == Cat.Express) return Structure.Viaduct;
        if (InTunnel(i, j, dir)) return Buried(i, j) ? Structure.TunnelB : Structure.TunnelA;
        return dir == 0 && IsRiver(i) ? Structure.Bridge : Structure.None;
    }

    /// <summary>
    /// Two roads cross here at different heights: the expressway above a street, or a regional road above the motorway.
    /// There is no way from one to the other.
    /// </summary>
    public bool IsCrossing(int i, int j)
    {
        if (Course != null) return false;
        bool motorway = Mod(i, RS) == 4 && Mod(j, RS) == 4 && NodeZone(i, j) == Zone.Motorway;
        return (motorway || Raised(i, j)) && EdgeExists(i, j, 1) && EdgeExists(i, j - 1, 1) && EdgeExists(i, j, 0) && EdgeExists(i - 1, j, 0);
    }

    // ---------------------------------------------------------------- quarters

    private enum Plan { Grid, Brick, Long, Square, Park, Ells, Pinwheel, HillPark }

    /// <summary>The street plan of a quarter: which of the streets inside it exist, and the park in it (in blocks from its corner), if any.</summary>
    private sealed class Quarter
    {
        public Plan Plan;
        public readonly bool[,] H = new bool[QS, QS + 1], V = new bool[QS + 1, QS];
        /// <summary>Park, as first and last+1 block: X0, Y0, X1, Y1 (none when X1 = X0).</summary>
        public int X0, Y0, X1, Y1;
        public double Hill;
        public bool HasPark => X1 > X0;
        public bool InPark(int x, int y) => x >= X0 && x < X1 && y >= Y0 && y < Y1;
    }
    private readonly Dictionary<long, Quarter> _quarters = new();

    private Quarter QuarterAt(int i, int j)
    {
        int qi = FloorDiv(i, QS), qj = FloorDiv(j, QS);
        long k = Key(qi, qj);
        if (_quarters.TryGetValue(k, out var q)) return q;
        if (_quarters.Count > 20_000) _quarters.Clear();
        return _quarters[k] = PlanQuarter(qi, qj);
    }

    private Quarter PlanQuarter(int qi, int qj)
    {
        var q = new Quarter();
        for (int a = 0; a < QS; a++) for (int b = 0; b <= QS; b++) { q.H[a, b] = true; q.V[b, a] = true; }
        int i0 = qi * QS, j0 = qj * QS;
        if (Course != null) return q;

        // Half of the hill park on either side of the tunnel.
        if (TunnelNear(i0, j0) is { } t && t.j == j0 + 2 && (t.i == i0 || t.i == i0 + QS))
        {
            bool left = t.i == i0 + QS;
            q.Plan = Plan.HillPark;
            q.X0 = left ? 2 : 0; q.X1 = q.X0 + 2; q.Y0 = 1; q.Y1 = 3; q.Hill = 15;
            q.H[q.X0, 2] = q.H[q.X0 + 1, 2] = false;
            int x = left ? 3 : 1;
            q.V[x, 1] = q.V[x, 2] = false;
            return q;
        }
        double r = R(qi, qj, 105, 0);
        q.Plan = r < 0.04 ? Plan.Grid : r < 0.18 ? Plan.Brick : r < 0.28 ? Plan.Long : r < 0.43 ? Plan.Square : r < 0.56 ? Plan.Park : r < 0.77 ? Plan.Ells : Plan.Pinwheel;
        Draw(q, qi, qj);
        // A street that has to be there (see Needed), a river or the edge of town leaves no room for a park: something else, then.
        bool room = true;
        for (int y = q.Y0; y < q.Y1; y++)
            for (int x = q.X0; x < q.X1; x++)
            {
                int ci = i0 + x, cj = j0 + y;
                if (!TownBlock(ci, cj) || IsRiver(ci) || x > q.X0 && Needed(ci, cj, 1) || y > q.Y0 && Needed(ci, cj, 0)) room = false;
            }
        if (!room)
        {
            q.X0 = q.X1 = q.Y0 = q.Y1 = 0; q.Hill = 0;
            if (q.Plan != Plan.Pinwheel) { q.Plan = R(qi, qj, 112, 0) < 0.5 ? Plan.Ells : Plan.Brick; Draw(q, qi, qj); }
        }
        return q;
    }

    private void Draw(Quarter q, int qi, int qj)
    {
        if (q.Plan == Plan.Grid) return;
        bool[,] h = new bool[QS, QS + 1], v = new bool[QS + 1, QS];
        void Across(int y, int from, int to) { for (int x = from; x < to; x++) h[x, y] = true; }
        void Down(int x, int from, int to) { for (int y = from; y < to; y++) v[x, y] = true; }
        int px0 = 0, py0 = 0, px1 = 0, py1 = 0;
        switch (q.Plan)
        {
            case Plan.Brick:
                for (int y = 1; y < QS; y++) Across(y, 0, 4);
                for (int y = 0; y < QS; y++) if (y % 2 == 0) Down(2, y, y + 1); else { Down(1, y, y + 1); Down(3, y, y + 1); }
                break;
            case Plan.Long:
                for (int y = 1; y < QS; y++) Across(y, 0, 4);
                Down(2, 0, 4);
                break;
            case Plan.Square:          // streets all round a green square of 2 x 2 blocks
                Across(1, 0, 4); Across(3, 0, 4); Down(1, 0, 4); Down(3, 0, 4);
                Across(2, 0, 1); Across(2, 3, 4);
                (px0, py0, px1, py1) = (1, 1, 3, 3);
                break;
            case Plan.Park:            // the city's big parks: 4 x 3 blocks
                Across(3, 0, 4); Down(1, 3, 4); Down(3, 3, 4);
                (px0, py0, px1, py1) = (0, 0, 4, 3);
                break;
            case Plan.Ells:
                Across(2, 0, 4); Down(2, 0, 2); Down(1, 2, 4); Down(3, 2, 4);
                Across(1, 0, 2); Across(3, 1, 3);
                break;
            case Plan.Pinwheel:
                Down(1, 0, 3); Across(1, 1, 4); Down(3, 1, 4); Across(3, 0, 3);
                if (R(qi, qj, 106, 0) < 0.55) (px0, py0, px1, py1) = (1, 1, 3, 3);
                break;
        }
        // Turned and mirrored at random.
        uint m = H(qi, qj, 107, 0);
        bool swap = (m & 1) != 0, fx = (m & 2) != 0, fy = (m & 4) != 0;
        for (int a = 0; a < QS; a++)
            for (int b = 0; b <= QS; b++)
            {
                // The piece of street (a, b) along x, and (b, a) along y, as drawn above.
                int ha = fx ? QS - 1 - a : a, hb = fy ? QS - b : b, vb = fx ? QS - b : b, va = fy ? QS - 1 - a : a;
                bool rim = b == 0 || b == QS;
                q.H[a, b] = rim || (swap ? v[hb, ha] : h[ha, hb]);
                q.V[b, a] = rim || (swap ? h[va, vb] : v[vb, va]);
            }
        if (px1 > px0)
        {
            if (swap) (px0, py0, px1, py1) = (py0, px0, py1, px1);
            if (fx) (px0, px1) = (QS - px1, QS - px0);
            if (fy) (py0, py1) = (QS - py1, QS - py0);
            (q.X0, q.Y0, q.X1, q.Y1) = (px0, py0, px1, py1);
            // A big park either climbs a hill or lies round a pond; a square may be a little mound.
            double k = R(qi, qj, 108, 0);
            q.Hill = q.Plan == Plan.Park ? (k < 0.6 ? 7 + 12 * k : 0) : k < 0.5 ? 0 : 5 * k;
        }
    }

    private bool TownBlock(int ci, int cj)
        => UrbanAt(ci, cj) >= Settlement.Town && UrbanAt(ci + 1, cj) >= Settlement.Town && UrbanAt(ci, cj + 1) >= Settlement.Town && UrbanAt(ci + 1, cj + 1) >= Settlement.Town;

    /// <summary>Streets every plan has to leave: round the edge of town, the quays, and those on either side of the expressway.</summary>
    private bool Needed(int i, int j, int dir)
    {
        if (!TownBlock(i, j) || !(dir == 0 ? TownBlock(i, j - 1) : TownBlock(i - 1, j))) return true;
        if (dir == 1 && (IsRiver(i) || IsRiver(i - 1))) return true;
        return dir == 0 && ExpressNear(i, j) is { } x && Math.Abs(j - x.J) == 1 && i >= x.I0 && i < x.I1;
    }

    /// <summary>A town street left out of the grid: blocks merge, and no two quarters look alike.</summary>
    private bool Removed(int i, int j, int dir)
    {
        if (UrbanAt(i, j) < Settlement.Town) return false;
        if (LeftOut(i, j, dir)) return true;
        // Between two quarters the through street is interrupted here and there, where both ends still lead somewhere else.
        // (No two of these share a junction.)
        bool cand = dir == 0 ? Mod(j, RS) == 0 && Mod(i, 2) == 0 : Mod(i, RS) == 0 && Mod(j, QS) == 1;
        if (!cand || R(i, j, dir, 41) > 0.6 || Needed(i, j, dir)) return false;
        if (ExpressNear(i, j) is { } x && dir == 0 && j == x.J) return false;
        if (dir == 0 && IsRiver(i)) return false;
        return Arms(i, j) >= 3 && Arms(i + (dir == 0 ? 1 : 0), j + (dir == 1 ? 1 : 0)) >= 3;
        int Arms(int a, int b) => (LeftOut(a, b, 0) ? 0 : 1) + (LeftOut(a, b, 1) ? 0 : 1) + (LeftOut(a - 1, b, 0) ? 0 : 1) + (LeftOut(a, b - 1, 1) ? 0 : 1);
    }

    private bool LeftOut(int i, int j, int dir)
    {
        if (dir == 0 && IsRiver(i)) return !BridgeRow(i, j);
        if (ExpressNear(i, j) is { } x)
        {
            if (dir == 0 && j == x.J && i >= x.I0 && i < x.I1) return false;
            // A street passes under the expressway, or stops short of it on both sides. (The quays always pass; next to the
            // level junctions the viaduct is still too low.)
            if (dir == 1 && (j == x.J || j == x.J - 1) && i > x.I0 && i < x.I1 && Mod(i, RS) != 4)
                return !(IsRiver(i) || IsRiver(i - 1)) && (R(i, x.J, 109, 0) > 0.6 || Ramp(i));
        }
        if (Needed(i, j, dir)) return false;
        var q = QuarterAt(i, j);
        int a = Mod(i, QS), b = Mod(j, QS);
        return dir == 0 ? !q.H[a, b] : !q.V[a, b];
    }

    /// <summary>The expressway is on its way up here, right after a level junction.</summary>
    private static bool Ramp(int i) => Mod(i, RS) is 3 or 5;

    /// <summary>What fills block (ci, cj), and how high the ground rises in the middle of it.</summary>
    public (CellFeature feature, double hill) FeatureAt(int ci, int cj)
    {
        if (Course != null) return default;
        if (IsRiver(ci)) return (CellFeature.River, 0);
        if (InGrownSquare(ci, cj) && InGrownSquare(ci + 1, cj + 1)) return default;
        if (UrbanAt(ci, cj) < Settlement.Town) return default;
        var q = QuarterAt(ci, cj);
        return q.HasPark && q.InPark(Mod(ci, QS), Mod(cj, QS)) ? (CellFeature.Park, q.Hill) : default;
    }

    /// <summary>
    /// A region as the full map shows it: what fills each block, then every road starting here (from x, y to x, y, structure, zone,
    /// half width). Straight from the plan: nothing is built or kept, so a region costs little however far away it is.
    /// </summary>
    public double[] MapOf(int ri, int rj)
    {
        int i0 = ri * RS, j0 = rj * RS;
        var all = new List<double>(RS * RS * 8);
        for (int j = j0; j < j0 + RS; j++)
            for (int i = i0; i < i0 + RS; i++) all.Add((int)FeatureAt(i, j).feature);
        for (int j = j0; j < j0 + RS; j++)
            for (int i = i0; i < i0 + RS; i++)
                for (int dir = 0; dir < 2; dir++)
                {
                    var cat = EdgeCat(i, j, dir);
                    if (cat == Cat.None) continue;
                    var a = NodePos(i, j); var b = dir == 0 ? NodePos(i + 1, j) : NodePos(i, j + 1);
                    var zone = cat is Cat.Motorway or Cat.Slip ? Zone.Motorway : Zone.City;
                    all.AddRange([a.X, a.Y, b.X, b.Y, (int)StructureOf(i, j, dir, cat), (int)zone, HalfOf(cat)]);
                }
        GrownMap(ri, rj, all);
        return all.ToArray();
    }

    /// <summary>One lawn for the whole park, however many blocks it covers (listed with its first block).</summary>
    private void AddPark(int ci, int cj, List<Building> list)
    {
        var q = QuarterAt(ci, cj);
        if (Mod(ci, QS) != q.X0 || Mod(cj, QS) != q.Y0) return;
        int x1 = ci + q.X1 - q.X0, y1 = cj + q.Y1 - q.Y0;
        double l = Inset(ci, cj, 1), r = Inset(x1, cj, 1), t = Inset(ci, cj, 0), b = Inset(ci, y1, 0);
        var p = NodePos(ci, cj); var e = NodePos(x1, y1);
        // Floors: which sides have no hedge, because the park goes on there (1 west, 2 east).
        list.Add(new Building(p.X + l, p.Y + t, e.X - r - p.X - l, e.Y - b - p.Y - t, (int)Math.Round(q.Hill), 1, (l == 0 ? 1 : 0) | (r == 0 ? 2 : 0)));
    }

    // ---------------------------------------------------------------- outline and heights

    /// <summary>Cities do not end in a straight line: each corner of the footprint is cut back, at a slant or by a step.</summary>
    private bool CutOff(SettlementPlan s, int i, int j, int i0, int j0, int i1, int j1)
    {
        if (s.Kind < Settlement.Medium) return false;
        bool east = i - i0 > i1 - i, south = j - j0 > j1 - j;
        int a = east ? i1 - i : i - i0, b = south ? j1 - j : j - j0, most = s.Kind == Settlement.Big ? 5 : 3;
        if (a + b >= most + 1) return false;
        uint h = H(s.R0i, s.R0j, 110, (east ? 1 : 0) + (south ? 2 : 0));
        int k = 1 + (int)(h % (uint)most);
        return (h & 256) == 0 ? a + b < k : a < Math.Min(k, 3) && b < Math.Max(1, most - 2 - (int)((h >> 9) & 1));
    }

    /// <summary>The land comes down to the river from both sides.</summary>
    private double TowardsRiver(int i, double z)
    {
        int si = FloorDiv(i, SC * RS);
        double d = double.MaxValue;
        for (int s = si - 1; s <= si + 1; s++)
        {
            int c = RiverColumn(s);
            if (c != int.MinValue) d = Math.Min(d, Math.Abs(i - c - 0.5) - 0.5);
        }
        double t = d / 11;
        if (t >= 1) return z;
        return QuayZ + (z - QuayZ) * t * t * (3 - 2 * t);
    }
}
