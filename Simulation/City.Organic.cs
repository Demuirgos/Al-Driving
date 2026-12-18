namespace ElDriving.Sim;

/// <summary>
/// Towns that grew: some settlements are not laid out on the grid but grown by <see cref="StreetNet"/>, with an old town,
/// ring roads, and quarters of their own direction, density and kind (dense medina, villas in gardens, flats, works).
/// Such a town fills the square of its footprint; the grid roads that arrive at the rim of the square come in at its gates
/// (grid nodes that also carry the town's roads), and nothing of the grid is left inside. Its roads and junctions are ordinary
/// <see cref="Node"/>s and <see cref="Edge"/>s, only at any angle; ids above <see cref="OrgNodeBase"/> and <see cref="OrgEdgeBase"/>.
/// </summary>
public sealed partial class City
{
    public const int OrgNodeBase = 1 << 30, OrgEdgeBase = 1 << 30;
    /// <summary>How far short of a grown town's junction a median ends: its corners are not square, and turning cars need the room.</summary>
    public const double MedianBack = 4;
    private const int OrgSlotNodes = 4096, OrgSlotEdges = 8192, OrgCell = 24;

    /// <summary>A grown town.</summary>
    public sealed class Organic
    {
        public int Si, Sj, Slot;
        public int I0, J0, I1, J1;          // the square, in grid nodes (its rim is part of it)
        public Vec2 Origin;
        public StreetNet Net = null!;
        public Settlement Kind;
        public double Density;              // 0 loose .. 1 packed (StreetNet.Density)
        public readonly List<Node> Nodes = new();
        public readonly List<Edge> Edges = new();
        public readonly int[] JointId = [];
        public readonly Dictionary<int, List<int>> GateEdges = new();   // grid gate node -> the town roads that start there
        public readonly Dictionary<long, List<int>> NodeCells = new(), EdgeCells = new();
        public readonly List<(StreetNet.Block b, Vec2[] poly)> Places = new();
        public readonly Dictionary<long, List<int>> PlaceCells = new();
        public readonly List<Building> Buildings = new();
        public readonly List<Vec2[]> Parks = new();
        public int Hub;
        public Organic(int joints) { JointId = new int[joints]; }
        public bool Holds(int i, int j) => i >= I0 && i <= I1 && j >= J0 && j <= J1;
        public bool HoldsInside(int i, int j) => i > I0 && i < I1 && j > J0 && j < J1;
        public bool Holds(Vec2 p) => p.X >= I0 * Block && p.X <= I1 * Block && p.Y >= J0 * Block && p.Y <= J1 * Block;
    }

    private readonly Dictionary<long, Organic?> _org = new();
    private readonly HashSet<long> _growing = new();

    /// <summary>Does the settlement of super-cell (si, sj) grow (rather than being laid out on the grid)? Cheap: nothing is built.</summary>
    public bool Grown(int si, int sj)
    {
        if (Course != null || si == 0 && sj == 0 || Math.Abs(si) >= 127 || Math.Abs(sj) >= 127) return false;
        var s = SettlementOf(si, sj);
        if (s.Kind is Settlement.None or Settlement.Village || RiverColumn(si) != int.MinValue) return false;
        return si == 1 && sj == 0 || GrowsAt(si, sj);
    }

    /// <summary>The settlement of super-cell (si, sj), if it is a town or more, grows rather than being laid out on the grid
    /// (most do; a river town always keeps its grid). Such a town gets the room of a medium city (see SettlementOf).</summary>
    private bool GrowsAt(int si, int sj) => Course == null && RiverColumn(si) == int.MinValue && R(si, sj, 131, 0) < 0.8;

    private static bool Heart(int si, int sj) => si is 0 or 1 && sj is 0 or 1;

    /// <summary>A big city on an even super-cell: laid out on the grid, or (most) grown. Even squares never touch.</summary>
    private bool EvenBig(int si, int sj)
    {
        if (si == 0 && sj == 0) return true;
        if (Mod(si, 2) != 0 || Mod(sj, 2) != 0 || Heart(si, sj)) return false;
        double r = R(si, sj, 1, 1);
        return r < 0.3 || r < 0.72 && GrowsAt(si, sj) && R(si, sj, 143, 0) < 0.8;
    }

    /// <summary>A grown town elsewhere that may take its whole super-cell.</summary>
    private bool OddBigMay(int si, int sj)
        => !(Mod(si, 2) == 0 && Mod(sj, 2) == 0) && !Heart(si, sj) && R(si, sj, 1, 1) < 0.72 && GrowsAt(si, sj) && R(si, sj, 144, 0) < 0.75;

    /// <summary>It does if no neighbour along a side is a big city and it outranks those that may become one (so two never
    /// share a side; their squares stay two blocks apart in any case, and a grown town keeps fields round its edge).</summary>
    private bool OddBig(int si, int sj)
    {
        if (!OddBigMay(si, sj)) return false;
        uint me = H(si, sj, 145, 0);
        foreach (var (di, dj) in new[] { (1, 0), (-1, 0), (0, 1), (0, -1) })
            {
                int ni = si + di, nj = sj + dj;
                if (EvenBig(ni, nj)) return false;
                if (OddBigMay(ni, nj) && H(ni, nj, 145, 0) >= me) return false;
            }
        return true;
    }

    /// <summary>The grown town of super-cell (si, sj), built on first use; null for a town on the grid (or no town).</summary>
    public Organic? OrganicOf(int si, int sj)
    {
        long k = Key(si, sj);
        if (_org.TryGetValue(k, out var o)) return o;
        if (!Grown(si, sj) || !_growing.Add(k)) return null;
        try
        {
            // Begun ahead of time (Pregrow)? Then finish it now.
            if (_pending.Remove(k, out var p)) { if (p.O != null) _org[k] = p.O; o = p.O; }
            using var it = p?.It ?? GrowTown(si, sj).GetEnumerator();
            while (it.MoveNext()) if (it.Current != null) o = it.Current;
        }
        finally { _growing.Remove(k); }
        return _org[k] = o;
    }

    /// <summary>A grown town begun ahead of time: how far it got, and the town once its roads are in.</summary>
    private sealed class Pending { public required IEnumerator<Organic?> It; public Organic? O; }
    private readonly Dictionary<long, Pending> _pending = new();
    private long? _pregrow;

    /// <summary>
    /// Grows the nearest grown town that is not built yet and lies within reach of p (about three kilometres) for up to ms
    /// milliseconds, so that it is ready before the driver (or the renderer, two regions ahead) asks for it: a big one takes
    /// seconds to grow. Nobody sees it half grown: anything that needs it first finishes it at once (OrganicOf).
    /// </summary>
    public void Pregrow(Vec2 p, double ms)
    {
        if (Course != null) return;
        var sw = System.Diagnostics.Stopwatch.StartNew();
        if (_pregrow is not { } k || !_pending.ContainsKey(k))
        {
            _pregrow = null;
            int si0 = FloorDiv(FloorDiv((int)Math.Floor(p.X / Block), RS), SC), sj0 = FloorDiv(FloorDiv((int)Math.Floor(p.Y / Block), RS), SC);
            double best = 3000; int gi = 0, gj = 0;
            for (int sj = sj0 - 1; sj <= sj0 + 1; sj++)
                for (int si = si0 - 1; si <= si0 + 1; si++)
                {
                    long key = Key(si, sj);
                    if (_org.ContainsKey(key) || _growing.Contains(key) || GrownSquare(si, sj) is not { } q || !Grown(si, sj)) continue;
                    var a = NodePos(q.i0, q.j0); var b = NodePos(q.i1, q.j1);
                    double d = Math.Max(Math.Max(a.X - p.X, p.X - b.X), Math.Max(a.Y - p.Y, p.Y - b.Y));
                    if (d < best) { best = d; _pregrow = key; (gi, gj) = (si, sj); }
                }
            if (_pregrow is not { } nk) return;
            k = nk;
            _pending[k] = new Pending { It = GrowTown(gi, gj).GetEnumerator() };
        }
        var pend = _pending[k];
        _growing.Add(k);
        if (pend.O != null) _org[k] = pend.O;   // its roads are in: the houses look them up
        bool done = false;
        try
        {
            while (sw.Elapsed.TotalMilliseconds < ms)
            {
                if (!pend.It.MoveNext()) { done = true; break; }
                if (pend.It.Current != null) pend.O = pend.It.Current;
            }
        }
        finally
        {
            _growing.Remove(k);
            if (done) { _pending.Remove(k); _org[k] = pend.O; pend.It.Dispose(); _pregrow = null; }
            else _org.Remove(k);
        }
    }

    /// <summary>The square of a grown town (footprint), without building the town.</summary>
    private (int i0, int j0, int i1, int j1)? GrownSquare(int si, int sj)
        => Grown(si, sj) ? Footprint(SettlementOf(si, sj)) : null;

    /// <summary>The grown town whose square holds grid node (i, j), rim included.</summary>
    public Organic? OrganicAt(int i, int j)
    {
        int si = FloorDiv(FloorDiv(i, RS), SC), sj = FloorDiv(FloorDiv(j, RS), SC);
        if (GrownSquare(si, sj) is not { } q || i < q.i0 || i > q.i1 || j < q.j0 || j > q.j1) return null;
        return OrganicOf(si, sj);
    }
    public Organic? OrganicAt(Vec2 p) => OrganicAt((int)Math.Round(p.X / Block), (int)Math.Round(p.Y / Block)) is { } o && o.Holds(p) ? o : null;

    /// <summary>Grid node (i, j) lies in the square of a grown town, or on its rim.</summary>
    private bool InGrownSquare(int i, int j, bool rim = true)
    {
        int si = FloorDiv(FloorDiv(i, RS), SC), sj = FloorDiv(FloorDiv(j, RS), SC);
        return GrownSquare(si, sj) is { } q && (rim ? i >= q.i0 && i <= q.i1 && j >= q.j0 && j <= q.j1 : i > q.i0 && i < q.i1 && j > q.j0 && j < q.j1);
    }

    /// <summary>The landscape of block (i, j) of a grown town: town, or its fields (null: not in a grown town).</summary>
    private Zone? GrownCell(int i, int j)
    {
        if (!InGrownSquare(i, j) || !InGrownSquare(i + 1, j + 1)) return null;
        int si = FloorDiv(FloorDiv(i, RS), SC), sj = FloorDiv(FloorDiv(j, RS), SC);
        if (_growing.Contains(Key(si, sj)) || OrganicOf(si, sj) is not { } o) return Zone.City;
        return PlaceAt(o, NodePos(i, j) + new Vec2(Block / 2, Block / 2)) is { Q: not Ward.Land } ? Zone.City : Zone.Rural;
    }

    /// <summary>Settlement at grid node (i, j) of a grown town: what is built there (none out in its fields).</summary>
    private Settlement GrownUrbanAt(int i, int j, SettlementPlan s)
    {
        var (i0, j0, i1, j1) = Footprint(s);
        if (i <= i0 || i >= i1 || j <= j0 || j >= j1) return Settlement.None;
        int si = FloorDiv(FloorDiv(i, RS), SC), sj = FloorDiv(FloorDiv(j, RS), SC);
        if (_growing.Contains(Key(si, sj))) return s.Kind;   // while it grows, all of the square counts
        var o = OrganicOf(si, sj);
        return o != null && PlaceAt(o, NodePos(i, j)) is { } b && b.Q != Ward.Land ? s.Kind : Settlement.None;
    }

    /// <summary>The district of a point in a grown town, from what its quarter is.</summary>
    private District GrownDistrict(Organic o, Vec2 p) => PlaceAt(o, p)?.Q switch
    {
        Ward.Medina => District.Souk,
        Ward.Centre => District.Centre,
        Ward.Works => District.Industrial,
        Ward.Land or null => District.Outside,
        Ward.Suburb => District.Outskirts,
        _ => District.Residential
    };

    public StreetNet.Block? PlaceAt(Organic o, Vec2 p)
    {
        if (!o.PlaceCells.TryGetValue(CellKey(p - o.Origin, 72), out var list)) return null;
        foreach (int k in list) if (o.Net.Inside(o.Places[k].b, p - o.Origin)) return o.Places[k].b;
        return null;
    }

    private static long CellKey(Vec2 p, double size) => Key((int)Math.Floor(p.X / size), (int)Math.Floor(p.Y / size));
    private static void Note(Dictionary<long, List<int>> cells, Vec2 a, Vec2 b, double pad, double size, int id)
    {
        int x0 = (int)Math.Floor((Math.Min(a.X, b.X) - pad) / size), x1 = (int)Math.Floor((Math.Max(a.X, b.X) + pad) / size);
        int y0 = (int)Math.Floor((Math.Min(a.Y, b.Y) - pad) / size), y1 = (int)Math.Floor((Math.Max(a.Y, b.Y) + pad) / size);
        for (int y = y0; y <= y1; y++)
            for (int x = x0; x <= x1; x++)
            {
                long k = Key(x, y);
                if (!cells.TryGetValue(k, out var l)) cells[k] = l = new();
                if (l.Count == 0 || l[^1] != id) l.Add(id);
            }
    }

    // ------------------------------------------------------------ growing a town

    /// <summary>Grows the town of super-cell (si, sj), a step at a time: it yields the town once its roads are in, and at the end.</summary>
    private IEnumerable<Organic?> GrowTown(int si, int sj)
    {
        var s = SettlementOf(si, sj);
        var (i0, j0, i1, j1) = Footprint(s);
        var origin = NodePos(i0, j0);
        double w = (i1 - i0) * Block, h = (j1 - j0) * Block;
        // The gates: rim nodes where a grid road comes in from outside. The one nearest the middle of each side leads to the centre.
        var gates = new List<(int i, int j, Vec2 at, int side)>();
        for (int i = i0 + 1; i < i1; i++)
        {
            if (EdgeExists(i, j0 - 1, 1)) gates.Add((i, j0, NodePos(i, j0) - origin, 0));
            if (EdgeExists(i, j1, 1)) gates.Add((i, j1, NodePos(i, j1) - origin, 2));
        }
        for (int j = j0 + 1; j < j1; j++)
        {
            if (EdgeExists(i0 - 1, j, 0)) gates.Add((i0, j, NodePos(i0, j) - origin, 3));
            if (EdgeExists(i1, j, 0)) gates.Add((i1, j, NodePos(i1, j) - origin, 1));
        }
        var main = new HashSet<int>();
        foreach (var side in gates.GroupBy(g => g.side))
        {
            var mid = side.Key % 2 == 0 ? new Vec2(w / 2, side.First().at.Y) : new Vec2(side.First().at.X, h / 2);
            main.Add(gates.IndexOf(side.MinBy(g => Vec2.Dist(g.at, mid) + R(g.i, g.j, 139, 0) * 40)));
        }
        double radius = Math.Min(w, h) * (s.Kind == Settlement.Big ? 0.48 : s.Kind == Settlement.Medium ? 0.47 : 0.42);
        // Some towns are loose, some packed; a big city always packed.
        double dense = s.Kind == Settlement.Big ? 0.75 + 0.25 * R(si, sj, 142, 0) : Math.Pow(R(si, sj, 142, 0), 0.7);
        var net = new StreetNet((int)H(si, sj, 132, 0), w, h, radius, gates.Select((g, k) => (g.at, main.Contains(k))).ToList(), dense, deferred: true);
        foreach (var _ in net.Steps()) yield return null;

        int slot = (si + 128) * 256 + (sj + 128);
        var o = new Organic(net.Joints.Count) { Si = si, Sj = sj, Slot = slot, I0 = i0, J0 = j0, I1 = i1, J1 = j1, Origin = origin, Net = net, Kind = s.Kind, Density = dense };
        foreach (var (b, k) in net.Blocks.Select((b, k) => (b, k)))
        {
            var poly = b.Loop.Select(n => net.Joints[n].P).ToArray();
            o.Places.Add((b, poly));
            Note(o.PlaceCells, new Vec2(poly.Min(p => p.X), poly.Min(p => p.Y)), new Vec2(poly.Max(p => p.X), poly.Max(p => p.Y)), 0, 72, k);
        }
        yield return null;
        // Junctions.
        for (int k = 0; k < net.Joints.Count; k++)
        {
            if ((k & 31) == 31) yield return null;
            if (net.Joints[k].To.All(m => net.RoadOf(k, m) == Road.Border)) { o.JointId[k] = -1; continue; }
            int gate = Array.IndexOf(net.GateJoint, k);
            if (gate >= 0) { o.JointId[k] = NodeId(gates[gate].i, gates[gate].j); continue; }
            var p = net.Joints[k].P + origin;
            int id = OrgNodeBase + slot * OrgSlotNodes + o.Nodes.Count;
            if (o.Nodes.Count >= OrgSlotNodes) throw new InvalidOperationException("Grown town too big");
            bool town = net.Joints[k].To.Any(m => net.RoadOf(k, m) is not (Road.Country or Road.Border))
                        && net.Blocks.Any(b => b.Q != Ward.Land && b.Loop.Contains(k));
            var n = new Node
            {
                Id = id, Pos = p, I = (int)Math.Floor(p.X / Block), J = (int)Math.Floor(p.Y / Block), Org = true,
                Zone = town ? Zone.City : Zone.Rural, Settlement = town ? s.Kind : Settlement.None
            };
            n.Z = n.ZH = n.ZV = Math.Round(LatticeZ(p), 2);
            n.LightOffset = R(si, sj, 133, k) * LightCycle;
            o.JointId[k] = id; o.Nodes.Add(n);
        }
        bool Inside(Vec2 local, Func<StreetNet.Block, bool> f) => net.Blocks.Any(b => f(b) && net.Inside(b, local));
        o.Hub = o.JointId[net.Hub];
        // Roads.
        int line = 0;
        foreach (var ((a, b), road) in net.Roads.OrderBy(r => r.Key).ToList())
        {
            if ((o.Edges.Count & 31) == 31) yield return null;
            if (road == Road.Border) continue;
            int ia = o.JointId[a], ib = o.JointId[b];
            if (ia > ib) (ia, ib) = (ib, ia);
            var pa = NodeOrGate(ia); var pb = NodeOrGate(ib);
            var e = new Edge { Id = OrgEdgeBase + slot * OrgSlotEdges + o.Edges.Count, A = ia, B = ib, Dir = (pb - pa).Normalized, Length = Vec2.Dist(pa, pb) };
            e.Horizontal = Math.Abs(e.Dir.X) >= Math.Abs(e.Dir.Y);
            bool town = ia >= OrgNodeBase && ib >= OrgNodeBase && Node(ia).Zone == Zone.City && Node(ib).Zone == Zone.City;
            Dress(e, town ? road : Road.Country, R(si, sj, 134, o.Edges.Count), (int)H(si, sj, 135, line++));
            o.Edges.Add(e);
            foreach (int end in new[] { ia, ib })
                if (end >= OrgNodeBase) Node(end).Edges.Add(e.Id);
                else { if (!o.GateEdges.TryGetValue(end, out var l)) o.GateEdges[end] = l = new(); l.Add(e.Id); }
        }
        Node Node(int id) => o.Nodes[(id - OrgNodeBase) % OrgSlotNodes];
        Vec2 NodeOrGate(int id) => id >= OrgNodeBase ? Node(id).Pos : NodePos(NodeIJ(id).i, NodeIJ(id).j);
        yield return null;
        for (int q = 0; q < o.Nodes.Count; q++)
        {
            var n = o.Nodes[q];
            ShapeJunction(n, n.Edges.Select(id => o.Edges[(id - OrgEdgeBase) % OrgSlotEdges]).Select(e => ArmOf(e, n.Id, n.Pos, NodeOrGate(e.Other(n.Id)))).ToList(), (int)H(si, sj, 136, n.Id));
            if ((q & 31) == 31) yield return null;
        }
        for (int k = 0; k < o.Nodes.Count; k++) Note(o.NodeCells, o.Nodes[k].Pos, o.Nodes[k].Pos, o.Nodes[k].Box + 12, OrgCell, k);
        for (int k = 0; k < o.Edges.Count; k++) Note(o.EdgeCells, NodeOrGate(o.Edges[k].A), NodeOrGate(o.Edges[k].B), o.Edges[k].Half + o.Edges[k].Shoulder + 2, OrgCell, k);
        _org[Key(si, sj)] = o;   // the houses look up the roads
        yield return o;
        foreach (var _ in Houses(o)) yield return null;
        yield return o;
    }

    /// <summary>Height of the land between the grid nodes (as <see cref="HeightAt"/> off the road).</summary>
    private double LatticeZ(Vec2 p)
    {
        double fx = p.X / Block, fy = p.Y / Block;
        int i = (int)Math.Floor(fx), j = (int)Math.Floor(fy);
        double tx = fx - i, ty = fy - j;
        return (ZAt(i, j) * (1 - tx) + ZAt(i + 1, j) * tx) * (1 - ty) + (ZAt(i, j + 1) * (1 - tx) + ZAt(i + 1, j + 1) * tx) * ty;
    }

    private static readonly string[] OldNames = { "Derb Sidi Bouloukat", "Derb Ben Jdia", "Derb Tazi", "Derb Lalla Zohra", "Derb Moulay Chrif", "Derb El Kebir", "Derb Sultan", "Derb Jdid" };
    private static readonly string[] NewNames = { "Rue des Orangers", "Rue des Oliviers", "Rue Al Yasmine", "Rue des Roses", "Rue Ibn Rochd", "Rue Al Farabi", "Rue Tarfaya", "Rue Al Khawarizmi", "Rue Ibn Zohr", "Rue Al Wahda", "Rue des Palmiers", "Rue Al Amal" };

    /// <summary>A road of the grown town: its width, lanes, speed and name.</summary>
    private static void Dress(Edge e, Road road, double r, int name)
    {
        e.Zone = road == Road.Country ? Zone.Rural : Zone.City;
        switch (road)
        {
            case Road.Main:
                e.Half = BoulevardHalf; e.LaneOff = BoulevardLaneOff; e.Lanes = 2; e.Shoulder = 4.0; e.Median = BoulevardMedian;
                e.Name = BdNames[Mod(name, BdNames.Length)];
                if (e.Length > 60 && r < 0.5) e.CrosswalkS = e.Length / 2;
                break;
            case Road.Avenue:
                e.Half = 5.0; e.LaneOff = 2.4; e.Shoulder = 4.0; e.Name = "Av. " + Root[Mod(name, Root.Length)];
                if (e.Length > 60 && r < 0.45) e.CrosswalkS = e.Length / 2;
                break;
            case Road.Lane:
                e.Half = 2.9; e.LaneOff = 1.45; e.Shoulder = 1.6; e.SpeedLimit = 30; e.Name = OldNames[Mod(name, OldNames.Length)];
                break;
            case Road.Country:
                // The way into town: short stretches between junctions, a continuous centre line.
                e.Shoulder = 2.4; e.SpeedLimit = 80; e.NoOvertake = true; e.Name = "Route " + Root[Mod(name, Root.Length)];
                break;
            default:
                e.Name = NewNames[Mod(name, NewNames.Length)];
                if (r < 0.05 && e.Length > 50) { e.School = true; e.SpeedLimit = 30; e.CrosswalkS = e.Length / 2; }
                else if (r < 0.15) e.SpeedLimit = 40;
                if (!e.HasCrosswalk && e.Length > 50 && r > 0.65) e.CrosswalkS = e.Length / 2;
                break;
        }
    }

/// <summary>A road at a junction, as far as its shape and its rules need: where it goes, which way, how wide, how big a road.</summary>
    private readonly record struct Arm(int To, Vec2 U, double Half, int Rank, bool Town, double Length);

    private static int Rank(Edge e) => e.Median > 0 ? 4 : e.Zone != Zone.City ? 3 : e.Half >= 5 ? 3 : e.Half >= 3.5 ? 2 : 1;
    private static int Rank(Cat c) => c switch
    {
        Cat.Motorway or Cat.Slip or Cat.Boulevard or Cat.Express => 4,
        Cat.Street => 2,
        Cat.Farm => 1,
        _ => 3
    };
    private static Arm ArmOf(Edge e, int from, Vec2 at, Vec2 to) => new(e.Other(from), (to - at).Normalized, e.Half, Rank(e), e.Zone == Zone.City, e.Length);

    /// <summary>A junction of a grown town: how big it is, which roads go through, what controls it, or the curve it is.</summary>
    private void ShapeJunction(Node n, List<Arm> arms, int hash)
    {
        n.Org = true;
        n.Arms = arms.Select(a => (a.To, a.U)).ToList();
        if (arms.Count == 2)
        {
            var (a1, a2) = (arms[0], arms[1]);
            double turn = Math.Acos(Math.Clamp(-Vec2.Dot(a1.U, a2.U), -1, 1));
            n.Main = new() { a1.To, a2.To };
            if (turn < 0.3) { n.Box = Math.Max(1.5, Math.Max(a1.Half, a2.Half) * Math.Tan(turn / 2) + 1); n.Hull = Hull(n, arms); return; }
            // A curve: a circle touching both roads.
            double want = n.Zone == Zone.City ? 16 : 45, t = Math.Min(0.42 * Math.Min(a1.Length, a2.Length), want * Math.Tan(turn / 2));
            n.Bend = true; n.Box = t; n.BendRadius = t / Math.Tan(turn / 2); n.BendHalf = Math.Max(a1.Half, a2.Half);
            n.BendCenter = n.Pos + (a1.U + a2.U).Normalized * (n.BendRadius / Math.Cos(turn / 2));
            return;
        }
        if (arms.Count < 2) { n.Main = arms.Select(a => a.To).ToList(); n.Hull = Hull(n, arms); return; }
        // How far along each road the junction reaches: where its edges meet those of the next road round.
        var round = arms.OrderBy(a => Math.Atan2(a.U.Y, a.U.X)).ToList();
        double box = BoxHalf;
        for (int k = 0; k < round.Count; k++)
        {
            var (ra, rb) = (round[k], round[(k + 1) % round.Count]);
            double ang = Math.Acos(Math.Clamp(Vec2.Dot(ra.U, rb.U), -1, 1));
            if (ang > 2.9) continue;
            double ha = ra.Half + (ra.Town ? 0.5 : 1.0), hb = rb.Half + (rb.Town ? 0.5 : 1.0);
            box = Math.Max(box, Math.Max((hb + ha * Math.Cos(ang)) / Math.Sin(ang), (ha + hb * Math.Cos(ang)) / Math.Sin(ang)));
        }
        n.Box = Math.Min(18, box + 0.5);
        n.Hull = Hull(n, arms);
        // The road through: the two arms most nearly in line, the bigger road first.
        (int, int) through = (0, 1); double best = 1e9;
        for (int a = 0; a < arms.Count; a++)
            for (int b = a + 1; b < arms.Count; b++)
            {
                double c = Vec2.Dot(arms[a].U, arms[b].U) - 0.3 * (arms[a].Rank + arms[b].Rank);
                if (c < best) { best = c; through = (a, b); }
            }
        n.Main = new() { arms[through.Item1].To, arms[through.Item2].To };
        int mainRank = Math.Min(arms[through.Item1].Rank, arms[through.Item2].Rank);
        int sideRank = arms.Where((_, k) => k != through.Item1 && k != through.Item2).Max(a => a.Rank);
        n.MajorHorizontal = true;
        double r = (hash & 0xFFFF) / 65536.0;
        if (Course == null && mainRank >= 3 && sideRank >= 3 && n.Zone == Zone.City) n.Control = NodeControl.Light;
        else if (mainRank > sideRank) n.Control = r < 0.55 ? NodeControl.Stop : NodeControl.Yield;
        else if (mainRank >= 3) n.Control = NodeControl.Light;
        else n.Control = r < (mainRank == 1 ? 0.7 : 0.35) ? NodeControl.Uncontrolled : r < 0.75 ? NodeControl.Stop : NodeControl.Yield;
    }

    /// <summary>The paved area of a junction: round the ends of its roads (counter-clockwise, the inside on the left of each side).</summary>
    private static Vec2[] Hull(Node n, List<Arm> arms)
    {
        var pts = new List<Vec2> { n.Pos };
        foreach (var a in arms) { pts.Add(n.Pos + a.U * n.Box + a.U.Right * a.Half); pts.Add(n.Pos + a.U * n.Box - a.U.Right * a.Half); }
        return ConvexHull(pts);
    }

    /// <summary>Traffic arriving at node n heading dirIn comes along the road through (the main road) rather than a side road.</summary>
    public static bool Along(Node n, Vec2 dirIn)
    {
        if (n.Main == null) return Math.Abs(dirIn.X) > 0.5;
        int from = -1; double best = -2;
        foreach (var (m, u) in n.Arms) { double d = -Vec2.Dot(u, dirIn); if (d > best) { best = d; from = m; } }
        return n.Main.Contains(from);
    }

    /// <summary>The gate nodes of grown towns: their grid roads, then the town's. (No edge is built here: the grid edges ask for this node.)</summary>
    private void OpenGate(Node n, List<(int id, Cat cat, bool horizontal, int other)> grid)
    {
        if (OrganicAt(n.I, n.J) is not { } o || !o.GateEdges.TryGetValue(n.Id, out var mine)) return;
        var arms = new List<Arm>();
        foreach (var g in grid)
        {
            var (oi, oj) = NodeIJ(g.other);
            arms.Add(new Arm(g.other, (NodePos(oi, oj) - n.Pos).Normalized, HalfOf(g.cat), Rank(g.cat), g.cat is Cat.Street or Cat.Boulevard or Cat.TownMain, Block));
        }
        foreach (var id in mine)
        {
            var e = o.Edges[(id - OrgEdgeBase) % OrgSlotEdges]; int to = e.Other(n.Id);
            n.Edges.Add(id);
            arms.Add(ArmOf(e, n.Id, n.Pos, to >= OrgNodeBase ? o.Nodes[(to - OrgNodeBase) % OrgSlotNodes].Pos : NodePos(NodeIJ(to).i, NodeIJ(to).j)));
        }
        // Out in the fields, or where the town comes up to the rim.
        if (mine.All(id => o.Edges[(id - OrgEdgeBase) % OrgSlotEdges].Zone != Zone.City) && n.Zone == Zone.City) { n.Zone = Zone.Rural; n.Settlement = Settlement.None; }
        ShapeJunction(n, arms, (int)H(n.I, n.J, 137, 0));
        if (!n.Bend && arms.Count == 2) n.Box = Math.Max(n.Box, BoxHalf);
        if (!n.Bend) n.Hull = Hull(n, arms);
    }

    // ------------------------------------------------------------ finding the road at a point

    private Location? LocateGrown(Vec2 p)
    {
        if (OrganicAt(p) is not { } o) return null;
        var best = new Location { Surface = Surface.Building, NodeId = -1, EdgeId = -1 };
        var key = CellKey(p, OrgCell);
        if (o.NodeCells.TryGetValue(key, out var nodes))
            foreach (int k in nodes)
            {
                var n = o.Nodes[k];
                if (JunctionAt(n, p, out double off, Nodes) is not { } hit) continue;
                if (hit) return new Location { Surface = Surface.Road, NodeId = n.Id, EdgeId = -1 };
                double verge = n.Edges.Max(id => Edges[id].Shoulder);
                if (off <= verge && best.Surface == Surface.Building) best = new Location { Surface = Surface.Sidewalk, NodeId = n.Id, EdgeId = -1 };
            }
        foreach (var gate in GatesNear(o, p))
        {
            var n = Nodes[gate];
            if (JunctionAt(n, p, out double off, Nodes) is true) return new Location { Surface = Surface.Road, NodeId = n.Id, EdgeId = -1 };
            if (off <= 2.4 && best.Surface == Surface.Building) best = new Location { Surface = Surface.Sidewalk, NodeId = n.Id, EdgeId = -1 };
        }
        if (o.EdgeCells.TryGetValue(key, out var edges))
            foreach (int k in edges)
            {
                var e = o.Edges[k]; var a = Nodes[e.A].Pos;
                double s = Vec2.Dot(p - a, e.Dir);
                if (s < 0 || s > e.Length) continue;
                if (Nodes[e.A].Bend && s < Nodes[e.A].Box || Nodes[e.B].Bend && s > e.Length - Nodes[e.B].Box) continue;
                double lat = Vec2.Dot(p - a, e.Dir.Right);
                if (Math.Abs(lat) <= e.Half)
                {
                    if (e.Median > 0 && Math.Abs(lat) < e.Median && s > Nodes[e.A].Box + MedianBack && s < e.Length - Nodes[e.B].Box - MedianBack && !(e.HasCrosswalk && Math.Abs(s - e.CrosswalkS) < 2.5))
                        return new Location { Surface = Surface.Building, EdgeId = e.Id, NodeId = -1, S = s, Lat = lat, Median = true };
                    return new Location { Surface = Surface.Road, EdgeId = e.Id, NodeId = -1, S = s, Lat = lat };
                }
                if (Math.Abs(lat) <= e.Half + e.Shoulder && best.Surface == Surface.Building)
                    best = new Location { Surface = Surface.Sidewalk, EdgeId = e.Id, NodeId = -1, S = s, Lat = lat };
            }
        return best;
    }

    private IEnumerable<int> GatesNear(Organic o, Vec2 p)
    {
        foreach (int g in o.GateEdges.Keys) if (Vec2.Dist(NodePos(NodeIJ(g).i, NodeIJ(g).j), p) < 30) yield return g;
    }

    /// <summary>Is p on the asphalt of junction n (null: nowhere near it)? off: how far outside it p is.</summary>
    private static bool? JunctionAt(Node n, Vec2 p, out double off, NodeTable nodes)
    {
        off = 1e9;
        if (Vec2.Dist(p, n.Pos) > n.Box * 1.5 + 12) return null;
        if (n.Bend)
        {
            // Only between the two ends of the curve.
            foreach (var (_, u) in n.Arms) if (Vec2.Dot(p - n.Pos, u) > n.Box) return null;
            off = Math.Abs(Vec2.Dist(p, n.BendCenter) - n.BendRadius) - n.BendHalf;
            return off <= 0;
        }
        var hull = n.Hull;
        if (hull == null) return null;
        bool inside = true; off = 0;
        for (int k = 0; k < hull.Length; k++)
        {
            var a = hull[k]; var b = hull[(k + 1) % hull.Length];
            double c = Vec2.Cross(b - a, p - a) / Math.Max(1e-9, (b - a).Length);
            if (c < 0) { inside = false; off = Math.Max(off, -c); }
        }
        return inside;
    }

    /// <summary>p lies in a convex outline (counter-clockwise), or within pad of it.</summary>
    public static bool InHull(Vec2[] hull, Vec2 p, double pad = 0)
    {
        for (int k = 0; k < hull.Length; k++)
        {
            var a = hull[k]; var b = hull[(k + 1) % hull.Length];
            if (Vec2.Cross(b - a, p - a) / Math.Max(1e-9, (b - a).Length) < -pad) return false;
        }
        return true;
    }

    private static Vec2[] ConvexHull(List<Vec2> pts)
    {
        var p = pts.OrderBy(v => v.X).ThenBy(v => v.Y).ToList();
        if (p.Count < 3) return p.ToArray();
        var h = new List<Vec2>();
        for (int pass = 0; pass < 2; pass++)
        {
            int start = h.Count;
            foreach (var v in p)
            {
                while (h.Count >= start + 2 && Vec2.Cross(h[^1] - h[^2], v - h[^2]) <= 0) h.RemoveAt(h.Count - 1);
                h.Add(v);
            }
            h.RemoveAt(h.Count - 1);
            p.Reverse();
        }
        return h.ToArray();
    }

    // ------------------------------------------------------------ what stands in a grown town

    private sealed record Kind(double W0, double W1, double D0, double D1, double Gap0, double Gap1, int F0, int F1, double Back, bool Rows, int BuildingKind);
    /// <summary>What is built in a quarter; the denser the town (d), the taller and closer.</summary>
    private static Kind? HousesOf(Ward q, double d) => q switch
    {
        Ward.Medina => new(6, 10, 9, 13, 0, 0, 1 + (int)Math.Round(d), 3 + (int)Math.Round(d), 0.5, true, 0),
        Ward.Centre => new(13, 22, 14, 19, 0, 0, 4 + (int)Math.Round(2 * d), 8 + (int)Math.Round(4 * d), 0.5, true, 0),
        Ward.Flats => new(26, 44, 12, 14, 7 * (1 - 0.6 * d), 14 * (1 - 0.6 * d), 4 + (int)Math.Round(2 * d), 7 + (int)Math.Round(3 * d), 4, true, 0),
        Ward.Villas => new(11, 15, 10, 13, 9, 15, 1, 2, 7, false, 0),
        Ward.Suburb => new(8, 12, 9, 12, 0, 2, 1, 3, 1, true, 0),
        Ward.Works => new(24, 46, 20, 32, 10, 16, 1, 1, 6, false, 4),
        _ => null
    };

    private IEnumerable<int> Houses(Organic o)
    {
        var rng = new Random((int)H(o.Si, o.Sj, 138, 0));
        foreach (var (b, local) in o.Places)
        {
            yield return 0;
            var poly = local.Select(p => p + o.Origin).ToArray();
            if (b.Q == Ward.Park) { o.Parks.Add(Inset(o, b, poly, 0.3) ?? poly); continue; }
            if (HousesOf(b.Q, o.Density) is not { } k) continue;
            var inner = Inset(o, b, poly, k.Back);
            if (inner == null) continue;
            var placed = new List<Vec2[]>();
            double ring = 0;
            for (int row = 0; row < (k.Rows ? 3 : 1); row++, ring += 0)
            {
                for (int side = 0; side < inner.Length; side++)
                {
                    yield return 0;
                    var a = inner[side]; var c = inner[(side + 1) % inner.Length];
                    double len = Vec2.Dist(a, c); if (len < k.W0) continue;
                    var u = (c - a).Normalized; var v = u.Right;   // inwards
                    double depth0 = row == 0 ? 0 : row * (k.D1 + 0.2);
                    for (double s = rng.NextDouble() * 2; s < len;)
                    {
                        double wdt = k.W0 + (k.W1 - k.W0) * rng.NextDouble(), d = k.D0 + (k.D1 - k.D0) * rng.NextDouble();
                        if (s + wdt > len) { wdt = len - s; if (wdt < k.W0 * 0.8) break; }
                        var o0 = a + u * s + v * depth0;
                        var rect = new[] { o0, o0 + u * wdt, o0 + u * wdt + v * d, o0 + v * d };
                        if (rect.All(q => InPoly(inner, q)) && !placed.Any(q => Overlap(q, rect)))
                        {
                            placed.Add(rect);
                            int floors = k.F0 + rng.Next(k.F1 - k.F0 + 1);
                            var mid = (rect[0] + rect[2]) * 0.5;
                            o.Buildings.Add(new Building(mid.X - wdt / 2, mid.Y - d / 2, wdt, d, rng.Next(6), k.BuildingKind, floors, Math.Atan2(u.Y, u.X)));
                            if (b.Q == Ward.Villas)
                            {
                                // The garden round the house, walled.
                                double gw = wdt + 8, gd = d + k.Back + 9;
                                var gm = o0 + u * (wdt / 2) + v * (d / 2 + 4.5 - k.Back / 2 + 0.5);
                                o.Buildings.Add(new Building(gm.X - gw / 2, gm.Y - gd / 2, gw, gd, rng.Next(6), 6, 0, Math.Atan2(u.Y, u.X)));
                                placed.Add(Box(gm, u, gw, gd));
                            }
                            s += wdt + k.Gap0 + (k.Gap1 - k.Gap0) * rng.NextDouble();
                        }
                        else s += 2.5;
                    }
                }
            }
            foreach (var _ in Fill(o, b.Q, k, inner, placed, rng)) yield return 0;
        }
    }

    /// <summary>A rectangle w along u and d across it, round its middle m.</summary>
    private static Vec2[] Box(Vec2 m, Vec2 u, double w, double d)
    {
        var v = u.Right;
        return new[] { m - u * (w / 2) - v * (d / 2), m + u * (w / 2) - v * (d / 2), m + u * (w / 2) + v * (d / 2), m - u * (w / 2) + v * (d / 2) };
    }

    /// <summary>
    /// The middle of a big block, behind the buildings along its streets: more of the same in rows along the block's longest
    /// side (yards and lanes between them), so that no block is a field of paving with a fringe of houses.
    /// </summary>
    private IEnumerable<int> Fill(Organic o, Ward q, Kind k, Vec2[] inner, List<Vec2[]> placed, Random rng)
    {
        int n = inner.Length, side = 0; double longest = 0;
        for (int s = 0; s < n; s++) { double l = Vec2.Dist(inner[s], inner[(s + 1) % n]); if (l > longest) { longest = l; side = s; } }
        var u = (inner[(side + 1) % n] - inner[side]).Normalized; var v = u.Right;
        double u0 = inner.Min(p => Vec2.Dot(p, u)), u1 = inner.Max(p => Vec2.Dot(p, u)), v0 = inner.Min(p => Vec2.Dot(p, v)), v1 = inner.Max(p => Vec2.Dot(p, v));
        // Room round each: a garden round a villa, a yard round a shed, a lane behind a row.
        double pad = q switch { Ward.Villas => 5, Ward.Works => 4, Ward.Flats => 5, Ward.Suburb => 1.5, _ => 0.6 };
        double rowGap = q switch { Ward.Villas => 14, Ward.Works => 9, Ward.Flats => 11, Ward.Suburb => 4, _ => 3 };
        double angle = Math.Atan2(u.Y, u.X);
        for (double vv = v0 + 1 + rng.NextDouble() * 3; vv + k.D0 < v1; vv += k.D1 + rowGap)
        {
            yield return 0;   // a row at a time
            for (double uu = u0 + 1 + rng.NextDouble() * 4; uu + k.W0 < u1;)
            {
                double w = k.W0 + (k.W1 - k.W0) * rng.NextDouble(), d = k.D0 + (k.D1 - k.D0) * rng.NextDouble();
                var m = u * (uu + w / 2) + v * (vv + d / 2);
                var rect = Box(m, u, w, d); var room = Box(m, u, w + 2 * pad, d + 2 * pad);
                if (!rect.All(p => InPoly(inner, p)) || !InPoly(inner, m) || placed.Any(p => Overlap(p, room))) { uu += 3; continue; }
                placed.Add(rect);
                o.Buildings.Add(new Building(m.X - w / 2, m.Y - d / 2, w, d, rng.Next(6), k.BuildingKind, k.F0 + rng.Next(k.F1 - k.F0 + 1), angle));
                if (q == Ward.Villas)
                {
                    double gw = w + 8, gd = d + 9;
                    var gm = m - v * 0.5;
                    o.Buildings.Add(new Building(gm.X - gw / 2, gm.Y - gd / 2, gw, gd, rng.Next(6), 6, 0, angle));
                    placed.Add(Box(gm, u, gw, gd));
                }
                uu += w + Math.Max(k.Gap0, 1) + (k.Gap1 - k.Gap0) * rng.NextDouble() + (q == Ward.Works ? 4 : 0);
            }
        }
    }

    /// <summary>The ground of a block inside its roads and pavements (and a little more: back), or null if nothing is left.</summary>
    private Vec2[]? Inset(Organic o, StreetNet.Block b, Vec2[] poly, double back)
    {
        int n = poly.Length;
        double area = 0; for (int k = 0; k < n; k++) area += Vec2.Cross(poly[k], poly[(k + 1) % n]);
        var pts = area < 0 ? poly.Reverse().ToArray() : poly;
        var loop = area < 0 ? Enumerable.Reverse(b.Loop).ToArray() : b.Loop.ToArray();
        var lines = new List<(Vec2 p, Vec2 d)>();
        for (int k = 0; k < n; k++)
        {
            var a = pts[k]; var c = pts[(k + 1) % n];
            var road = o.Net.RoadOf(loop[k], loop[(k + 1) % n]);
            double off = road switch { Road.Main => BoulevardHalf + 4, Road.Avenue => 9, Road.Lane => 4.5, Road.Country => 6, Road.Border => 0, _ => RoadHalf + Sidewalk } + back;
            var d = (c - a).Normalized; lines.Add((a + d.Right * off, d));
        }
        var res = new List<Vec2>();
        for (int k = 0; k < n; k++)
        {
            var (p1, d1) = lines[(k + n - 1) % n]; var (p2, d2) = lines[k];
            double den = Vec2.Cross(d1, d2);
            if (Math.Abs(den) < 0.08) { res.Add(p2); continue; }
            double t = Vec2.Cross(p2 - p1, d2) / den;
            res.Add(p1 + d1 * t);
        }
        // An inset that turned inside out (a thin block) is no ground to build on.
        double a2 = 0; for (int k = 0; k < n; k++) a2 += Vec2.Cross(res[k], res[(k + 1) % n]);
        if (a2 < 200) return null;
        for (int k = 0; k < n; k++)
        {
            var e = res[(k + 1) % n] - res[k];
            if (Vec2.Dot(e, lines[k].d) < 0) return null;
        }
        return res.ToArray();
    }

    private static bool InPoly(Vec2[] poly, Vec2 p)
    {
        bool c = false;
        for (int i = 0, j = poly.Length - 1; i < poly.Length; j = i++)
            if (poly[i].Y > p.Y != poly[j].Y > p.Y && p.X < (poly[j].X - poly[i].X) * (p.Y - poly[i].Y) / (poly[j].Y - poly[i].Y) + poly[i].X) c = !c;
        return c;
    }

    private static bool Overlap(Vec2[] a, Vec2[] b)
    {
        // Far apart (most are): their boxes do not meet.
        if (Span(a, new Vec2(1, 0)).hi < Span(b, new Vec2(1, 0)).lo || Span(b, new Vec2(1, 0)).hi < Span(a, new Vec2(1, 0)).lo
            || Span(a, new Vec2(0, 1)).hi < Span(b, new Vec2(0, 1)).lo || Span(b, new Vec2(0, 1)).hi < Span(a, new Vec2(0, 1)).lo) return false;
        for (int pass = 0; pass < 2; pass++)
        {
            var poly = pass == 0 ? a : b;
            for (int k = 0; k < poly.Length; k++)
            {
                var e = poly[(k + 1) % poly.Length] - poly[k]; var ax = new Vec2(-e.Y, e.X);
                var (a0, a1) = Span(a, ax); var (b0, b1) = Span(b, ax);
                if (a1 <= b0 + 0.05 || b1 <= a0 + 0.05) return false;
            }
        }
        return true;
    }

    /// <summary>How far an outline reaches along an axis.</summary>
    private static (double lo, double hi) Span(Vec2[] poly, Vec2 ax)
    {
        double lo = double.MaxValue, hi = double.MinValue;
        foreach (var p in poly) { double d = Vec2.Dot(p, ax); if (d < lo) lo = d; if (d > hi) hi = d; }
        return (lo, hi);
    }

    /// <summary>The middle of a grown town: the hub of its old roads, or (a town on the grid) the given node.</summary>
    public int TownHeart(int si, int sj, int i, int j) => OrganicOf(si, sj) is { } o ? o.Hub : NodeId(i, j);

    // ------------------------------------------------------------ heights in curves

    /// <summary>Height of the road in a curve: up to the middle that of the road coming in, then that of the one going out.</summary>
    private double BendZ(Node n, Vec2 p)
    {
        var (m1, u1) = n.Arms[0]; var (m2, u2) = n.Arms[1];
        var e1 = EdgeBetween(n.Id, m1)!; var e2 = EdgeBetween(n.Id, m2)!;
        var r = p - n.BendCenter;
        var t1 = n.Pos + u1 * n.Box - n.BendCenter; var t2 = n.Pos + u2 * n.Box - n.BendCenter;
        double all = Math.Acos(Math.Clamp(Vec2.Dot(t1, t2) / (t1.Length * t2.Length), -1, 1));
        double a1 = Math.Acos(Math.Clamp(Vec2.Dot(r, t1) / Math.Max(1e-9, r.Length * t1.Length), -1, 1));
        double f = all < 1e-6 ? 0.5 : Math.Clamp(a1 / all, 0, 1);
        var (e, d) = f < 0.5 ? (e1, n.Box * (1 - 2 * f)) : (e2, n.Box * (2 * f - 1));
        return EdgeZ(e, e.A == n.Id ? d : e.Length - d);
    }

    // ------------------------------------------------------------ ids

    private Organic OrgOf(int id, int slotSize, int baseId)
    {
        int slot = (id - baseId) / slotSize;
        return OrganicOf(slot / 256 - 128, slot % 256 - 128) ?? throw new InvalidOperationException($"No grown town for id {id}");
    }
    private Node OrgNode(int id) => OrgOf(id, OrgSlotNodes, OrgNodeBase).Nodes[(id - OrgNodeBase) % OrgSlotNodes];
    private Edge OrgEdge(int id) => OrgOf(id, OrgSlotEdges, OrgEdgeBase).Edges[(id - OrgEdgeBase) % OrgSlotEdges];

    /// <summary>Which way a road of a junction runs: along the road through (main) or across it. On the grid, x or y.</summary>
    public static Vec2 AxisOf(Node n, bool main)
    {
        if (n.Main == null) return main ? new Vec2(1, 0) : new Vec2(0, 1);
        foreach (var (to, u) in n.Arms) if (n.Main.Contains(to) == main) return u;
        return main ? new Vec2(1, 0) : new Vec2(0, 1);
    }

    // ------------------------------------------------------------ regions and the map

    /// <summary>What of a grown town lies in region (ri, rj): its junctions, roads, houses and parks.</summary>
    private void GrownRegion(int ri, int rj, RegionContent rc)
    {
        if (OrganicOf(FloorDiv(ri, SC), FloorDiv(rj, SC)) is not { } o) return;
        bool Here(Vec2 p) => RegionAt(p) == (ri, rj);
        foreach (var n in o.Nodes) if (Here(n.Pos)) rc.Nodes.Add(n.Id);
        foreach (var e in o.Edges) if (Here((Nodes[e.A].Pos + Nodes[e.B].Pos) * 0.5)) rc.Edges.Add(e.Id);
        foreach (var b in o.Buildings) if (Here(new Vec2(b.X + b.W / 2, b.Y + b.H / 2))) rc.Buildings.Add(b);
        foreach (var park in o.Parks) if (Here(new Vec2(park.Average(q => q.X), park.Average(q => q.Y)))) rc.Parks.Add(park);
    }

    /// <summary>The roads of a grown town for the full map (as <see cref="MapOf"/>).</summary>
    private void GrownMap(int ri, int rj, List<double> all)
    {
        int si = FloorDiv(ri, SC), sj = FloorDiv(rj, SC);
        if (GrownSquare(si, sj) is not { } q || OrganicOf(si, sj) is not { } o) return;
        foreach (var e in o.Edges)
        {
            var a = Nodes[e.A].Pos; var b = Nodes[e.B].Pos;
            if (RegionAt((a + b) * 0.5) != (ri, rj)) continue;
            all.AddRange([a.X, a.Y, b.X, b.Y, 0, (int)e.Zone == (int)Zone.City ? 0 : 1, e.Half]);
        }
    }

    /// <summary>A grown town near a region, for the renderer: its junctions and roads within a block of it, and its blocks
    /// there as rows (what fills it, then the outline x, y...).</summary>
    public (List<Node> nodes, List<Edge> edges, List<double[]> places) GrownNear(int ri, int rj)
    {
        var nodes = new List<Node>(); var edges = new List<Edge>(); var places = new List<double[]>();
        if (OrganicOf(FloorDiv(ri, SC), FloorDiv(rj, SC)) is not { } o) return (nodes, edges, places);
        double x0 = ri * RS * Block - Block, y0 = rj * RS * Block - Block, x1 = (ri + 1) * RS * Block + Block, y1 = (rj + 1) * RS * Block + Block;
        bool Near(Vec2 p) => p.X >= x0 && p.X <= x1 && p.Y >= y0 && p.Y <= y1;
        var seen = new HashSet<int>();
        foreach (var e in o.Edges)
        {
            var a = Nodes[e.A]; var b = Nodes[e.B];
            if (!Near(a.Pos) && !Near(b.Pos) && !Near((a.Pos + b.Pos) * 0.5)) continue;
            edges.Add(e);
            foreach (var n in new[] { a, b }) if (n.Id >= OrgNodeBase && seen.Add(n.Id)) nodes.Add(n);
        }
        foreach (var (b, local) in o.Places)
        {
            var poly = local.Select(p => p + o.Origin).ToArray();
            if (poly.Max(p => p.X) < x0 || poly.Min(p => p.X) > x1 || poly.Max(p => p.Y) < y0 || poly.Min(p => p.Y) > y1) continue;
            places.Add(poly.SelectMany(p => new[] { Math.Round(p.X, 2), Math.Round(p.Y, 2) }).Prepend((double)(int)b.Q).ToArray());
        }
        return (nodes, edges, places);
    }
}
