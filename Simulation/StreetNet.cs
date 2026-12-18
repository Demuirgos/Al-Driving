namespace ElDriving.Sim;

public enum Road { Border, Motorway, Main, Avenue, Street, Lane, Country, Farm }
/// <summary>What a quarter is like: it sets its street pattern, how dense it is and what is built there.</summary>
public enum Ward { Land, Medina, Centre, Flats, Villas, Suburb, Works, Park, River }

/// <summary>
/// The streets of one square of the world, grown rather than ruled: first the roads that lead somewhere and the rings round
/// the old town, then each piece of land between them is divided again and again, as owners divide land, until the blocks are
/// as small as the quarter wants them. Every quarter has a direction and a block size of its own, so where two meet, odd
/// corners, triangles and crescents are left over.
/// </summary>
public sealed class StreetNet
{
    public sealed class Joint { public Vec2 P; public readonly List<int> To = new(); }
    public sealed class Block { public List<int> Loop = new(); public Ward Q; public double Turn; public bool Done; public int Depth; }
    public readonly List<Joint> Joints = new();
    public readonly Dictionary<(int, int), Road> Roads = new();
    public readonly List<Block> Blocks = new();
    private readonly Dictionary<(int, int), Block> _side = new();   // the block to the left of a directed road
    private Random _rng = new(0);
    /// <summary>The square the town grows in (W x H metres from the origin) and the joints where roads come in from outside.</summary>
    public readonly double W, H;
    public readonly int[] GateJoint;
    public int Hub, Attempts;
    public readonly double Density;

    /// <param name="gates">Where roads come in, on the rim of the square; the main ones lead to the centre.</param>
    /// <param name="density">0: a loose town of villas, houses and gardens; 1: a packed city, its centre spreading far out.</param>
    /// <param name="deferred">Grow nothing yet: the caller runs <see cref="Steps"/> a little at a time.</param>
    public StreetNet(int seed, double w, double h, double radius, IReadOnlyList<(Vec2 at, bool main)> gates, double density = 0.5, bool deferred = false)
    {
        W = w; H = h; GateJoint = new int[gates.Count]; Density = density;
        _seed = seed; _radius = radius; _gates = gates;
        if (!deferred) foreach (var _ in Steps()) { }
    }
    private readonly int _seed; private readonly double _radius; private readonly IReadOnlyList<(Vec2 at, bool main)> _gates;

    /// <summary>Grows the town, one block at a time (each step a few milliseconds at most).</summary>
    public IEnumerable<int> Steps()
    {
        // A town that came out badly (a junction with too many roads, or roads at too sharp an angle) is grown again.
        for (int attempt = 0; ; attempt++)
        {
            _rng = new Random(_seed + attempt * 7919);
            Joints.Clear(); Roads.Clear(); Blocks.Clear(); _side.Clear(); Stuck.Clear();
            Attempts = attempt + 1;
            // A town that will not come out right at its full size is drawn a little smaller each time.
            using var grow = Grow(attempt < 12 ? _radius : _radius * Math.Pow(0.985, attempt - 11), _gates).GetEnumerator();
            bool failed = false;
            for (; ; )
            {
                bool more;
                try { more = grow.MoveNext(); }
                catch (InvalidOperationException) when (attempt < 24) { failed = true; break; }
                if (!more) break;
                yield return 0;
            }
            if (!failed && (Sound() || attempt >= 24)) yield break;
        }
    }

    /// <summary>At most four roads at a junction, never closer than 40 degrees, and no road shorter than its junctions need.</summary>
    public List<string> Faults()
    {
        var l = new List<string>();
        for (int k = 0; k < Joints.Count; k++)
        {
            var j = Joints[k];
            if (j.To.Count > 4) l.Add($"deg {j.To.Count} at {j.P.X:0},{j.P.Y:0}");
            foreach (int a in j.To) foreach (int b in j.To) if (a < b && Cos(P(a) - j.P, P(b) - j.P) > 0.77) l.Add($"angle {Math.Acos(Cos(P(a) - j.P, P(b) - j.P)) * 57.3:0} at {j.P.X:0},{j.P.Y:0} roads {RoadOf(k, a)}/{RoadOf(k, b)} deg {j.To.Count}");
        }
        foreach (var r in Roads) if (r.Value != Road.Border && Vec2.Dist(P(r.Key.Item1), P(r.Key.Item2)) <= 18) l.Add($"short {r.Value} {Vec2.Dist(P(r.Key.Item1), P(r.Key.Item2)):0} at {P(r.Key.Item1).X:0},{P(r.Key.Item1).Y:0}");
        return l;
    }
    private bool Sound()
    {
        foreach (var j in Joints)
        {
            if (j.To.Count > 4) return false;
            foreach (int a in j.To) foreach (int b in j.To) if (a < b && Cos(P(a) - j.P, P(b) - j.P) > 0.77) return false;
        }
        return Roads.All(r => r.Value == Road.Border || Vec2.Dist(P(r.Key.Item1), P(r.Key.Item2)) > 18);
    }

    private double Rnd(double a, double b) => a + (b - a) * _rng.NextDouble();
    private static (int, int) Key(int a, int b) => a < b ? (a, b) : (b, a);
    public Road RoadOf(int a, int b) => Roads[Key(a, b)];
    private static double Cross(Vec2 a, Vec2 b) => a.X * b.Y - a.Y * b.X;
    private Vec2 P(int n) => Joints[n].P;

    // ------------------------------------------------------------ editing the network

    private int Add(Vec2 p) { Joints.Add(new Joint { P = p }); return Joints.Count - 1; }
    private void Link(int a, int b, Road r) { Roads[Key(a, b)] = r; if (!Joints[a].To.Contains(b)) { Joints[a].To.Add(b); Joints[b].To.Add(a); } }
    private void Own(Block b) { for (int k = 0; k < b.Loop.Count; k++) _side[(b.Loop[k], b.Loop[(k + 1) % b.Loop.Count])] = b; }

    /// <summary>A new joint on the road from a to b.</summary>
    private int Cut(int a, int b, Vec2 p)
    {
        int n = Add(p); var r = RoadOf(a, b);
        Roads.Remove(Key(a, b)); Joints[a].To.Remove(b); Joints[b].To.Remove(a);
        Link(a, n, r); Link(n, b, r);
        foreach (var (u, v) in new[] { (a, b), (b, a) })
            if (_side.Remove((u, v), out var f)) { f.Loop.Insert(f.Loop.IndexOf(u) + 1, n); _side[(u, n)] = f; _side[(n, v)] = f; }
        return n;
    }

    /// <summary>A road through a block, from one joint of its edge to another: two blocks.</summary>
    private Block Divide(Block f, int from, int to, IReadOnlyList<Vec2> via, Road r)
    {
        var mid = via.Select(Add).ToList();
        var path = new List<int> { from }; path.AddRange(mid); path.Add(to);
        for (int k = 0; k + 1 < path.Count; k++) Link(path[k], path[k + 1], r);
        int i = f.Loop.IndexOf(from), j = f.Loop.IndexOf(to), n = f.Loop.Count;
        var one = new List<int>(); for (int k = i; ; k = (k + 1) % n) { one.Add(f.Loop[k]); if (k == j) break; }
        var two = new List<int>(); for (int k = j; ; k = (k + 1) % n) { two.Add(f.Loop[k]); if (k == i) break; }
        one.AddRange(Enumerable.Reverse(mid)); two.AddRange(mid);
        var g = new Block { Loop = two, Q = f.Q, Turn = f.Turn, Depth = f.Depth + 1 };
        f.Loop = one; f.Depth++;
        Own(f); Own(g); Blocks.Add(g);
        return g;
    }

    // ------------------------------------------------------------ measuring

    public double Area(Block b) { double a = 0; for (int k = 0; k < b.Loop.Count; k++) a += Cross(P(b.Loop[k]), P(b.Loop[(k + 1) % b.Loop.Count])); return Math.Abs(a / 2); }
    public Vec2 Middle(Block b)
    {
        double a = 0, x = 0, y = 0; var o = P(b.Loop[0]);
        for (int k = 0; k < b.Loop.Count; k++) { var p = P(b.Loop[k]) - o; var q = P(b.Loop[(k + 1) % b.Loop.Count]) - o; double c = Cross(p, q); a += c; x += (p.X + q.X) * c; y += (p.Y + q.Y) * c; }
        return Math.Abs(a) < 1e-6 ? o : o + new Vec2(x / (3 * a), y / (3 * a));
    }
    public bool Inside(Block b, Vec2 p)
    {
        bool c = false; var l = b.Loop;
        for (int i = 0, j = l.Count - 1; i < l.Count; j = i++)
        { var u = P(l[i]); var v = P(l[j]); if (u.Y > p.Y != v.Y > p.Y && p.X < (v.X - u.X) * (p.Y - u.Y) / (v.Y - u.Y) + u.X) c = !c; }
        return c;
    }
    private static double Cos(Vec2 a, Vec2 b) => Vec2.Dot(a, b) / Math.Max(1e-9, a.Length * b.Length);

    /// <summary>A road leaving joint n towards d meets the others at a fair angle, and goes on straight if it crosses.</summary>
    private bool Fits(int n, Vec2 d, double cosMin = 0.56)
    {
        var to = Joints[n].To; if (to.Count >= 4) return false;
        bool opposite = false;
        foreach (int m in to) { double c = Cos(P(m) - P(n), d); if (c > cosMin) return false; if (c < -0.93) opposite = true; else if (c < -0.6 && to.Count >= 2) return false; }
        if (to.Count == 3 && !opposite) return false;
        // A side road comes off a straight stretch or a gentle curve, not out of a corner.
        return to.Count != 2 || opposite || Cos(P(to[0]) - P(n), P(to[1]) - P(n)) < -0.75;
    }
    private static bool Closed(Road r) => r is Road.Border or Road.Motorway;
    /// <summary>How far apart junctions on a road of this kind must be (the wide ones have big junctions).</summary>
    private static double Spacing(Road r) => r switch { Road.Main => 62, Road.Avenue => 48, Road.Country => 50, Road.Street => 34, _ => 24 };

    /// <summary>The joint for a road from inside block f that reaches its edge at p on side k, or -1. Nothing is changed yet when try is set.</summary>
    private (int side, int joint, Vec2 p)? End(Block f, int k, Vec2 p, Vec2 d, double gap)
    {
        int a = f.Loop[k], b = f.Loop[(k + 1) % f.Loop.Count];
        double da = Vec2.Dist(p, P(a)), db = Vec2.Dist(p, P(b));
        int near = da < db ? a : b;
        gap = Math.Max(gap, Spacing(RoadOf(a, b)));
        if (Math.Min(da, db) < gap) return Joints[near].To.Count >= 2 && !Joints[near].To.Any(m => Closed(RoadOf(near, m))) && Fits(near, d) ? (k, near, P(near)) : null;
        if (Closed(RoadOf(a, b)) || Math.Abs(Cos(P(b) - P(a), d)) > 0.56) return null;
        return (k, -1, p);
    }

    /// <summary>First side of block f that the ray from p along d meets.</summary>
    private (int k, Vec2 at)? Hit(Block f, Vec2 p, Vec2 d)
    {
        double best = 1e18; (int, Vec2)? hit = null;
        for (int k = 0; k < f.Loop.Count; k++)
        {
            var a = P(f.Loop[k]); var e = P(f.Loop[(k + 1) % f.Loop.Count]) - a;
            double den = Cross(d, e); if (Math.Abs(den) < 1e-9) continue;
            double t = Cross(a - p, e) / den, u = Cross(a - p, d) / den;
            if (t > 1e-6 && u >= 0 && u <= 1 && t < best) { best = t; hit = (k, p + d * t); }
        }
        return hit;
    }

    private double Clear(Block f, Vec2 a, Vec2 b, params int[] except)
    {
        double m = 1e9; var d = b - a; double l2 = Math.Max(1e-9, d.LengthSq);
        foreach (int n in f.Loop)
        {
            if (except.Contains(n)) continue;
            double t = Math.Clamp(Vec2.Dot(P(n) - a, d) / l2, 0, 1); m = Math.Min(m, Vec2.Dist(P(n), a + d * t));
        }
        return m;
    }

    // ------------------------------------------------------------ how a quarter divides

    private sealed record Habit(double Area, double Gap, double Jitter, double Bow, double Own, Road Road);
    private static Habit HabitOf(Ward q) => q switch
    {
        Ward.Medina => new(2100, 27, 0.30, 0.10, 0.0, Road.Lane),
        Ward.Centre => new(5200, 38, 0.10, 0, 0.75, Road.Street),
        Ward.Flats => new(8200, 40, 0.12, 0.03, 0.8, Road.Street),
        Ward.Villas => new(9500, 40, 0.18, 0.20, 0.35, Road.Street),
        Ward.Suburb => new(6500, 36, 0.14, 0.08, 0.6, Road.Street),
        Ward.Works => new(24000, 50, 0.08, 0, 0.9, Road.Street),
        _ => new(150000, 60, 0.25, 0.16, 0.0, Road.Country)
    };

    /// <summary>Cuts block f in two by a new street (or marks it done); a few tries at a time.</summary>
    private IEnumerable<int> Split(Block f)
    {
        var h = HabitOf(f.Q);
        double area = Area(f), want = h.Area * Rnd(0.75, 1.7) * (1.15 - 0.3 * Density);   // a dense town has smaller blocks
        if (f.Q is Ward.Park or Ward.River || area < want * 1.25) { f.Done = true; yield break; }
        if (f.Q is Ward.Villas && area is > 14000 and < 60000 && _rng.NextDouble() < 0.6 && Crescent(f, h)) yield break;
        var mid = Middle(f);
        (double score, (int, int, Vec2) a, (int, int, Vec2) b, List<Vec2> via)? best = null;
        for (int tries = 0; tries < 70; tries++)
        {
            if (tries % 15 == 14) yield return 0;
            // Along the quarter's own direction, or square to one of the block's sides.
            double ang;
            if (_rng.NextDouble() < h.Own) ang = f.Turn + (_rng.Next(2) == 0 ? 0 : Math.PI / 2);
            else { int s = _rng.Next(f.Loop.Count); var e = P(f.Loop[(s + 1) % f.Loop.Count]) - P(f.Loop[s]); ang = Math.Atan2(e.Y, e.X) + Math.PI / 2; }
            ang += Rnd(-h.Jitter, h.Jitter) * 0.5;
            var d = Vec2.FromAngle(ang);
            double spread = Math.Sqrt(area) * (tries < 35 ? 0.2 : 0.35);
            var p = mid + new Vec2(Rnd(-spread, spread), Rnd(-spread, spread));
            if (!Inside(f, p)) continue;
            if (Hit(f, p, d) is not { } x || Hit(f, p, -d) is not { } y || x.k == y.k) continue;
            var via = new List<Vec2>(); double len = Vec2.Dist(x.at, y.at);
            if (len < h.Gap) continue;
            var dx = d; var dy = -d;
            if (h.Bow > 0 && len > h.Gap * 3.2 && _rng.NextDouble() < 0.8)
            {
                // A road that sweeps: a shallow arc, in pieces.
                double bow = Rnd(-h.Bow, h.Bow) * len; int n = Math.Clamp((int)(len / (h.Gap * 1.6)), 2, 6);
                for (int q = 1; q < n; q++) { double t = q / (double)n; via.Add(y.at + (x.at - y.at) * t + d.Right * (bow * 4 * t * (1 - t))); }
                if (via.Any(v => !Inside(f, v))) continue;
                dx = (x.at - via[^1]).Normalized; dy = (y.at - via[0]).Normalized;
            }
            if (End(f, x.k, x.at, -dx, h.Gap) is not { } ea || End(f, y.k, y.at, -dy, h.Gap) is not { } eb || ea.joint >= 0 && ea.joint == eb.joint) continue;
            if (ea.joint >= 0 && eb.joint >= 0 && Joints[ea.joint].To.Contains(eb.joint)) continue;
            var line = new List<Vec2> { eb.p }; line.AddRange(via); line.Add(ea.p);
            double clear = 1e9; for (int q = 0; q + 1 < line.Count; q++) clear = Math.Min(clear, Clear(f, line[q], line[q + 1], ea.joint, eb.joint, f.Loop[ea.side], f.Loop[(ea.side + 1) % f.Loop.Count], f.Loop[eb.side], f.Loop[(eb.side + 1) % f.Loop.Count]));
            if (clear < Math.Min(h.Gap * 0.6, 26)) continue;
            // Two halves of about the same size, cut across the long way.
            double left = 0; int i0 = ea.side, i1 = eb.side; var poly = new List<Vec2> { ea.p };
            for (int q = (i0 + 1) % f.Loop.Count; ; q = (q + 1) % f.Loop.Count) { poly.Add(P(f.Loop[q])); if (q == i1) break; }
            poly.Add(eb.p); poly.AddRange(via);
            for (int q = 0; q < poly.Count; q++) left += Cross(poly[q], poly[(q + 1) % poly.Count]);
            double share = Math.Abs(left / 2) / area, lo = f.Q == Ward.Land ? 0.1 : 0.18; if (share < lo || share > 1 - lo) continue;
            double score = len / Math.Sqrt(area) + Math.Abs(share - 0.5) * 1.2 + Rnd(0, 0.25) + (ea.joint >= 0 ? 0.12 : 0) + (eb.joint >= 0 ? 0.12 : 0);
            if (best == null || score < best.Value.score) best = (score, ea, eb, via);
        }
        if (best is not { } w) { f.Done = true; Stuck.Add(f); yield break; }
        int ja = w.a.Item2 >= 0 ? w.a.Item2 : -1, jb = w.b.Item2 >= 0 ? w.b.Item2 : -1;
        int a0 = f.Loop[w.a.Item1], a1 = f.Loop[(w.a.Item1 + 1) % f.Loop.Count], b0 = f.Loop[w.b.Item1], b1 = f.Loop[(w.b.Item1 + 1) % f.Loop.Count];
        if (ja < 0) ja = Cut(a0, a1, w.a.Item3);
        if (jb < 0) jb = Cut(b0, b1, w.b.Item3);
        Divide(f, jb, ja, w.via, h.Road);
    }

    /// <summary>A half circle of houses: a street that leaves a road and comes back to it.</summary>
    private bool Crescent(Block f, Habit h)
    {
        for (int tries = 0; tries < 8; tries++)
        {
            int k = _rng.Next(f.Loop.Count); int a = f.Loop[k], b = f.Loop[(k + 1) % f.Loop.Count];
            var e = P(b) - P(a); double len = e.Length, r = Rnd(38, 56);
            if (Closed(RoadOf(a, b)) || len < 2 * r + 2 * h.Gap) continue;
            var u = e.Normalized; double at = Rnd(r + h.Gap, len - r - h.Gap);
            var c = P(a) + u * at; var v = u.Right; if (!Inside(f, c + v * 5)) v = -v;
            var arc = new List<Vec2>();
            for (int q = 0; q <= 6; q++) { double t = Math.PI * q / 6; arc.Add(c - u * (r * Math.Cos(t)) + v * (22 + r * Math.Sin(t))); }
            if (arc.Any(p => !Inside(f, p) || f.Loop.Any(n => Vec2.Dist(P(n), p) < h.Gap * 0.8)) || Hit(f, c + v * (r + 22), v) is { } w && Vec2.Dist(w.at, c + v * (r + 22)) < h.Gap * 1.2) continue;
            int m = Cut(a, b, c - u * r), n2 = Cut(m, b, c + u * r);
            var g = Divide(f, m, n2, arc, Road.Street);
            foreach (var x in new[] { f, g }) if (Area(x) < 9000) x.Done = true;
            return true;
        }
        return false;
    }

    // ------------------------------------------------------------ the first roads

    private Block Find(Vec2 p) => Blocks.First(b => Inside(b, p));
    private static List<Vec2> Bowed(Vec2 a, Vec2 b, double bow, int n)
    {
        var l = new List<Vec2>(); var r = (b - a).Normalized.Right;
        for (int q = 1; q < n; q++) { double t = q / (double)n; l.Add(a + (b - a) * t + r * (bow * 4 * t * (1 - t))); }
        return l;
    }
    /// <summary>The joint where the road chain (given joints) is d metres from point c, made if needed.</summary>
    private int On(List<int> chain, Vec2 c, double d)
    {
        for (int k = 0; k + 1 < chain.Count; k++)
        {
            double u = Vec2.Dist(P(chain[k]), c), v = Vec2.Dist(P(chain[k + 1]), c);
            if (u <= d && v > d)
            {
                double t = (d - u) / (v - u), l = Vec2.Dist(P(chain[k]), P(chain[k + 1]));
                if (t * l < 48 && k > 0) return chain[k]; if ((1 - t) * l < 48 && k + 2 < chain.Count) return chain[k + 1];
                int n = Cut(chain[k], chain[k + 1], Vec2.Lerp(P(chain[k]), P(chain[k + 1]), t)); chain.Insert(k + 1, n); return n;
            }
        }
        return chain[^1];
    }

    public readonly List<Block> Stuck = new();
    public Vec2 Centre; public double Radius;
    private IEnumerable<int> Grow(double radius, IReadOnlyList<(Vec2 at, bool main)> gates)
    {
        Radius = radius;
        int[] corner = { Add(new(0, 0)), Add(new(W, 0)), Add(new(W, H)), Add(new(0, H)) };
        for (int k = 0; k < 4; k++) Link(corner[k], corner[(k + 1) % 4], Road.Border);
        var all = new Block { Loop = corner.ToList() }; Blocks.Add(all); Own(all);
        // The old town lies where the roads from the main gates meet, a little towards the middle.
        var c = Centre = new Vec2(W * Rnd(0.46, 0.54), H * Rnd(0.46, 0.54));
        {
            Vec2? ns = null, we = null, ns2 = null, we2 = null;
            foreach (var g in gates.Where(g => g.main))
            {
                if (g.at.Y < 1e-6) ns = g.at; else if (g.at.Y > H - 1e-6) ns2 = g.at;
                else if (g.at.X < 1e-6) we = g.at; else if (g.at.X > W - 1e-6) we2 = g.at;
            }
            if (ns is { } a && ns2 is { } b && we is { } d && we2 is { } e)
            {
                double den = Cross(b - a, e - d);
                if (Math.Abs(den) > 1e-6)
                {
                    var x = a + (b - a) * (Cross(d - a, e - d) / den);
                    c = Centre = Vec2.Lerp(x, c, 0.4);
                }
            }
            else if (ns is { } a1 && ns2 is { } b1) c = Centre = Vec2.Lerp(Vec2.Lerp(a1, b1, 0.5), c, 0.4);
            else if (we is { } d1 && we2 is { } e1) c = Centre = Vec2.Lerp(Vec2.Lerp(d1, e1, 0.5), c, 0.4);
        }
        for (int k = 0; k < gates.Count; k++)
        {
            var g = gates[k].at;
            var side = Roads.Where(r => r.Value == Road.Border).Select(r => r.Key).First(r => OnSegment(P(r.Item1), P(r.Item2), g));
            GateJoint[k] = Cut(side.Item1, side.Item2, g);
        }
        static bool OnSegment(Vec2 a, Vec2 b, Vec2 p) => Math.Abs(Cross(b - a, p - a)) < 1e-6 * (b - a).Length && Vec2.Dot(p - a, b - a) > 0 && Vec2.Dot(p - b, a - b) > 0;
        Vec2 Inward(Vec2 g) => g.X < 1e-6 ? new(1, 0) : g.X > W - 1e-6 ? new(-1, 0) : g.Y < 1e-6 ? new(0, 1) : new(0, -1);
        // The old roads: from the main gates to the middle of the old town, leaving each gate square to the rim.
        List<Vec2> Arm(int k)
        {
            var to = gates[k].at; double len = Vec2.Dist(c, to);
            var dir = Vec2.FromAngle(Math.Atan2(to.Y - c.Y, to.X - c.X) + Rnd(-0.15, 0.15));
            var p1 = c + dir * (len * 0.42); var p2 = to + Inward(to) * (len * 0.3);
            var l = new List<Vec2>(); int n = Math.Max(2, (int)(len / 75));
            for (int q = 1; q < n; q++) { double t = q / (double)n, w = 1 - t; l.Add(c * (w * w * w) + p1 * (3 * w * w * t) + p2 * (3 * w * t * t) + to * (t * t * t)); }
            l.Add(to + Inward(to) * Math.Min(40, len * 0.2));
            return l;
        }
        var mains = Enumerable.Range(0, gates.Count).Where(k => gates[k].main).OrderBy(k => Math.Atan2(gates[k].at.Y - c.Y, gates[k].at.X - c.X)).ToList();
        if (mains.Count == 0) mains.Add(0);
        var arms = new List<int>[mains.Count];
        // The first two (as nearly opposite as can be) make one road through the middle.
        int m0 = 0, m1 = mains.Count > 1 ? mains.Count / 2 : -1;
        if (m1 >= 0)
        {
            var a = Arm(mains[m0]); a.Reverse(); int before = Joints.Count; Hub = before + a.Count;
            Divide(all, GateJoint[mains[m0]], GateJoint[mains[m1]], a.Append(c).Concat(Arm(mains[m1])).ToList(), Road.Main);
            arms[m0] = new List<int> { Hub }; for (int q = Hub - 1; q >= before; q--) arms[m0].Add(q); arms[m0].Add(GateJoint[mains[m0]]);
            arms[m1] = new List<int> { Hub }; for (int q = Hub + 1; q < Joints.Count; q++) arms[m1].Add(q); arms[m1].Add(GateJoint[mains[m1]]);
        }
        else
        {
            var a = Arm(mains[0]); a.Reverse(); int before = Joints.Count;
            // A town with a single way in: the road ends in a loop round the middle.
            Divide(all, GateJoint[mains[0]], GateJoint[mains[0]], a, Road.Main); Hub = before + a.Count - 1;
            arms[0] = new List<int> { Hub }; for (int q = Hub - 1; q >= before; q--) arms[0].Add(q); arms[0].Add(GateJoint[mains[0]]);
        }
        var parent = new int[mains.Count]; Array.Fill(parent, -1);
        for (int k = 0; k < mains.Count; k++)
        {
            if (arms[k] != null) continue;
            int start = Joints.Count, g = GateJoint[mains[k]];
            // A gate on much the same side as a road already there: its road joins that one part-way out, square to it.
            var dk = (P(g) - c).Normalized; int near = -1; double nearCos = Math.Cos(50 * Math.PI / 180);
            for (int x = 0; x < mains.Count; x++)
                if (arms[x] != null && Cos(P(arms[x][1]) - c, dk) > nearCos) { nearCos = Cos(P(arms[x][1]) - c, dk); near = x; }
            if (near >= 0 && Branch(near, g) is { } branch) { arms[k] = branch; parent[k] = near; continue; }
            Divide(Blocks.First(b => b.Loop.Contains(g) && b.Loop.Contains(Hub)), Hub, g, Arm(mains[k]), Road.Main);
            arms[k] = new List<int> { Hub }; for (int q = start; q < Joints.Count; q++) arms[k].Add(q); arms[k].Add(g);
        }
        List<int>? Branch(int from, int g)
        {
            var chain = arms[from]; double want = Math.Max(90, 0.45 * Vec2.Dist(P(g), c));
            int best = -1; double bestD = double.MaxValue;
            for (int q = 1; q + 1 < chain.Count; q++) { double d = Math.Abs(Vec2.Dist(P(chain[q]), c) - want); if (d < bestD) { bestD = d; best = q; } }
            if (best < 0) return null;
            int root = chain[best]; var t = P(root);
            var along = (P(chain[best + 1]) - P(chain[best - 1])).Normalized; var n = along.Right;
            if (Vec2.Dot(n, P(g) - t) < 0) n = -n;
            if (!Fits(root, n)) return null;
            var to = P(g); double len = Vec2.Dist(t, to);
            Vec2 p1 = t + n * (len * 0.35), p2 = to + Inward(to) * (len * 0.3);
            var pts = new List<Vec2>(); int cnt = Math.Max(2, (int)(len / 75));
            for (int q = 1; q < cnt; q++) { double s = q / (double)cnt, w = 1 - s; pts.Add(t * (w * w * w) + p1 * (3 * w * w * s) + p2 * (3 * w * s * s) + to * (s * s * s)); }
            pts.Add(to + Inward(to) * Math.Min(40, len * 0.2));
            var f = Blocks.FirstOrDefault(b => b.Loop.Contains(g) && b.Loop.Contains(root) && pts.All(p => Inside(b, p)));
            if (f == null) return null;
            int start = Joints.Count;
            Divide(f, root, g, pts, Road.Main);
            var l = new List<int> { root }; for (int q = start; q < Joints.Count; q++) l.Add(q); l.Add(g);
            return l;
        }
        yield return 0;
        // Rings: the line of the old walls, then the boulevards, then the edge of town. None is a circle.
        double ph = Rnd(0, 6.28), ph2 = Rnd(0, 6.28);
        double Far(double a) => 1 + 0.15 * Math.Sin(2 * a + ph) + 0.10 * Math.Sin(3 * a + ph2);
        // No ring goes nearer the rim of the square than 45 m.
        double Room(double a)
        {
            var d = Vec2.FromAngle(a); double t = double.MaxValue;
            if (d.X > 1e-9) t = Math.Min(t, (W - c.X) / d.X); else if (d.X < -1e-9) t = Math.Min(t, -c.X / d.X);
            if (d.Y > 1e-9) t = Math.Min(t, (H - c.Y) / d.Y); else if (d.Y < -1e-9) t = Math.Min(t, -c.Y / d.Y);
            return t - 45;
        }
        double Ring(double ring, double a) => Math.Min(radius * ring * Far(a), Room(a) * Math.Min(1, ring + 0.05));
        double[] rings = radius > 550 ? new[] { 0.25, 0.62, 1.0 } : radius > 330 ? new[] { 0.36, 1.0 } : new[] { 1.0 };
        for (int ri = 0; ri < rings.Length; ri++)
        {
            int na = arms.Length; var on = new int[na]; var an = new double[na];
            foreach (bool branches in new[] { false, true })
                for (int k = 0; k < na; k++)
                {
                    if (parent[k] >= 0 != branches) continue;
                    var g = P(arms[k][^1]); double a0 = Math.Atan2(g.Y - c.Y, g.X - c.X), d = Ring(rings[ri], a0);
                    // Inside the place where a branch leaves its road, the ring meets that road only.
                    on[k] = branches && Vec2.Dist(P(arms[k][0]), c) >= d - 25 ? on[parent[k]] : On(arms[k], c, d);
                    an[k] = Math.Atan2(P(on[k]).Y - c.Y, P(on[k]).X - c.X);
                }
            for (int k = 0; k < na; k++)
            {
                int q = (k + 1) % na; double a = an[k], b = an[q]; while (b <= a) b += 2 * Math.PI;
                double ra = Vec2.Dist(P(on[k]), c), rb = Vec2.Dist(P(on[q]), c); int n = Math.Max(3, (int)((b - a) * (ra + rb) / 2 / (ri == 0 ? 48 : 82)));
                var arc = new List<Vec2>();
                for (int s = 1; s < n; s++)
                {
                    double t = s / (double)n, w = a + (b - a) * t, r0 = ra + (rb - ra) * t, r1 = Ring(rings[ri], w), m = Math.Min(1, Math.Min(t, 1 - t) * 4);
                    arc.Add(c + Vec2.FromAngle(w) * (r0 + (r1 - r0) * m));
                }
                var f = Blocks.Where(x => x.Loop.Contains(on[k]) && x.Loop.Contains(on[q])).FirstOrDefault(x => Inside(x, arc[arc.Count / 2]));
                if (f == null || on[k] == on[q] && na > 1) continue;
                Divide(f, on[k], on[q], arc, ri == rings.Length - 1 ? Road.Street : ri == 0 ? Road.Main : Road.Avenue);
            }
        }
        yield return 0;
        // Avenues from ring to ring, each at its own place: they seldom line up.
        foreach (var f in Blocks.ToList())
        {
            double r = Vec2.Dist(Middle(f), c) / radius; if (r > 1.0 || r < rings[0] * 0.9) continue;
            int n = r < 0.55 ? 1 : 2; var todo = new List<Block> { f };
            for (int k = 0; k < n; k++)
                foreach (var t in todo.ToList())
                {
                    if (Area(t) < 70000) continue;
                    for (int tries = 0; tries < 30; tries++)
                    {
                        var m = Middle(t) + new Vec2(Rnd(-60, 60), Rnd(-60, 60)); if (!Inside(t, m)) continue;
                        var d = (m - c).Normalized; double skew = Rnd(-0.5, 0.5); d = Vec2.FromAngle(Math.Atan2(d.Y, d.X) + skew);
                        if (Hit(t, m, d) is not { } x || Hit(t, m, -d) is not { } y || x.k == y.k) continue;
                        if (End(t, x.k, x.at, -d, 45) is not { } ea || End(t, y.k, y.at, d, 45) is not { } eb || ea.joint >= 0 || eb.joint >= 0) continue;
                        int a0 = t.Loop[ea.side], a1 = t.Loop[(ea.side + 1) % t.Loop.Count], b0 = t.Loop[eb.side], b1 = t.Loop[(eb.side + 1) % t.Loop.Count];
                        int ja = Cut(a0, a1, ea.p), jb = Cut(b0, b1, eb.p);
                        todo.Add(Divide(t, jb, ja, Bowed(eb.p, ea.p, Rnd(-0.06, 0.06) * Vec2.Dist(ea.p, eb.p), Math.Max(2, (int)(Vec2.Dist(ea.p, eb.p) / 90))), Road.Avenue));
                        break;
                    }
                }
        }
        yield return 0;
        // The other roads from outside run in to the edge of town.
        for (int k = 0; k < gates.Count; k++)
        {
            if (mains.Contains(k)) continue;
            int g = GateJoint[k]; var at = gates[k].at;
            if (!GateRoad(g, at)) GateLink(g);
        }
        // Every road from outside comes in: run it square off the rim, then towards the middle (bending a little if it must).
        bool GateRoad(int g, Vec2 at)
        {
            foreach (double reach in new[] { 45.0, 70, 30, 100 })
            {
                var via = at + Inward(at) * reach;
                var f = Blocks.FirstOrDefault(b => b.Loop.Contains(g) && Inside(b, via)); if (f == null) continue;
                if (Hit(f, at + Inward(at) * 0.5, Inward(at)) is not { } wall || Vec2.Dist(wall.at, at) < reach + 12) continue;
                var d0 = (c - via).Normalized;
                foreach (double turn in new[] { 0.0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1 })
                {
                    var d = Vec2.FromAngle(Math.Atan2(d0.Y, d0.X) + turn);
                    if (Hit(f, via, d) is not { } x || End(f, x.k, x.at, -d, 50) is not { } e || e.joint == g) continue;
                    double len = Vec2.Dist(via, e.p);
                    if (len < 40 || turn != 0 && len > 320) continue;
                    var pts = Bowed(via, e.p, Rnd(-0.1, 0.1) * len, Math.Max(2, (int)(len / 90))).Prepend(via).ToList();
                    if (turn != 0 && !pts.Skip(1).All(p => Inside(f, p))) continue;
                    int j0 = e.joint >= 0 ? e.joint : Cut(f.Loop[e.side], f.Loop[(e.side + 1) % f.Loop.Count], e.p);
                    Divide(f, g, j0, pts, Road.Country);
                    return true;
                }
            }
            return false;
        }
        // Failing that, straight to the nearest junction of its block that takes another road.
        void GateLink(int g)
        {
            var f = Blocks.FirstOrDefault(b => b.Loop.Contains(g)); if (f == null) return;
            // The edge of town close by: a short road straight across to it.
            var a0 = P(g); var inward = Inward(a0);
            if (Hit(f, a0 + inward * 0.5, inward) is { } w && Vec2.Dist(w.at, a0) >= 18 && End(f, w.k, w.at, -inward, 30) is { } e && e.joint != g)
            {
                int j0 = e.joint >= 0 ? e.joint : Cut(f.Loop[e.side], f.Loop[(e.side + 1) % f.Loop.Count], e.p);
                Divide(f, g, j0, Array.Empty<Vec2>(), Road.Country);
                return;
            }
            // Or into the corner of town just there.
            if (Hit(f, a0 + inward * 0.5, inward) is { } w2 && Vec2.Dist(w2.at, a0) >= 18)
            {
                int s0 = f.Loop[w2.k], s1 = f.Loop[(w2.k + 1) % f.Loop.Count];
                if (!Closed(RoadOf(s0, s1)))
                {
                    int near = Vec2.Dist(P(s0), w2.at) < Vec2.Dist(P(s1), w2.at) ? s0 : s1;
                    int j0 = Vec2.Dist(P(near), w2.at) >= 30 ? Cut(s0, s1, w2.at) : Joints[near].To.Count <= 3 && near != g ? near : -1;
                    if (j0 >= 0) { Divide(f, g, j0, Array.Empty<Vec2>(), Road.Country); return; }
                }
            }
            foreach (int j in f.Loop.Where(j => j != g && !corner.Contains(j) && !GateJoint.Contains(j) && Joints[j].To.Count >= 2
                                                && Joints[j].To.Any(m => !Closed(RoadOf(j, m)))).OrderBy(j => Vec2.Dist(P(j), P(g))))
            {
                var a = P(g); var b = P(j); double len = Vec2.Dist(a, b); if (len < 40) continue;
                int n = Math.Max(2, (int)(len / 80));
                var via = Enumerable.Range(1, n - 1).Select(q => Vec2.Lerp(a, b, q / (double)n)).ToList();
                bool ok = true;
                for (double t = 0.04; t < 0.97 && ok; t += 0.03) ok = Inside(f, Vec2.Lerp(a, b, t));
                if (!ok || Clear(f, a + (b - a).Normalized * 6, b - (b - a).Normalized * 6, g, j) < 12 || !Fits(j, a - b, 0.8)) continue;
                Divide(f, g, j, via, Road.Country);
                return;
            }
        }
        yield return 0;
        // What each quarter became.
        double villas = Rnd(0, 6.28), works = villas + Math.PI + Rnd(-0.7, 0.7);
        foreach (var b in Blocks)
        {
            var m = Middle(b) - c; double r = m.Length / radius, a = Math.Atan2(m.Y, m.X); double Off(double x) => Math.Abs(Math.IEEERemainder(a - x, 2 * Math.PI));
            b.Turn = Rnd(0, Math.PI / 2);
            // The denser the town, the further its centre reaches and the fewer villas it has.
            double centre = rings.Length > 2 ? 0.62 + 0.2 * Density : rings[0] + 0.45 * Density;
            b.Q = !IsTown(b) ? Ward.Land : r < rings[0] ? Ward.Medina : r < centre ? (_rng.NextDouble() < 0.65 ? Ward.Centre : Ward.Flats)
                : Off(villas) < 1.1 - 0.85 * Density ? Ward.Villas : Off(works) < 0.5 ? Ward.Works : _rng.NextDouble() < 0.3 + 0.6 * Density ? Ward.Flats : Ward.Suburb;
        }
        bool IsTown(Block b) => b.Loop.All(n => Vec2.Dist(P(n), c) < radius * 1.35) && !b.Loop.Any(n => corner.Contains(n) || GateJoint.Contains(n));
        for (int k = 0; k < Blocks.Count; k++) while (!Blocks[k].Done)
        {
            var b = Blocks[k]; double a = Area(b);
            if (b.Q is Ward.Flats or Ward.Centre or Ward.Villas or Ward.Suburb && a is > 9000 and < 48000 && _rng.NextDouble() < 0.09 - 0.05 * Density) { b.Q = Ward.Park; b.Done = true; break; }
            foreach (var _ in Split(b)) yield return 0;
            yield return 0;
        }
    }
}
