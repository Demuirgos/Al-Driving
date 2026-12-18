namespace ElDriving.Sim;

/// <summary>An intersection a path goes through: where to stop and how it is entered/left.</summary>
public sealed class PathStop
{
    public int Node;
    public double StopS;   // stop line, along the path
    public double BoxS;    // where the intersection box begins
    public double ExitS;   // where the path leaves the box (end of the turn curve)
    public double TurnStartS; // where the curve through the junction begins
    public double Radius = double.PositiveInfinity; // turn radius (infinite when going straight)
    public bool Roundabout;
    public Vec2 DirIn;
    public Vec2 DirOut;
    public int EdgeIn;
    public int EdgeOut;
}

public sealed class PathSpan
{
    public double S0, S1;
    public int Edge;
    public int FromNode;
    public double StartOffset; // distance from the box edge of FromNode to S0 (the previous turn ends this far into the edge)
}

/// <summary>A single-lane section on the path.</summary>
public sealed class PathNarrow
{
    public int Edge;
    public int FromNode;     // the end we enter from
    public double EnterS, ExitS;
    public bool Priority;    // we have priority over oncoming traffic here (uphill)
}

/// <summary>A drivable polyline through the city along lane centres, with intersections annotated.</summary>
public sealed class Path
{
    public readonly List<Vec2> Pts = new();
    public readonly List<double> Cum = new();
    public readonly List<PathStop> Stops = new();
    public readonly List<PathSpan> Spans = new();
    public readonly List<PathNarrow> Narrows = new();
    public readonly List<int> NodeSeq = new();
    public double Length => Cum.Count == 0 ? 0 : Cum[^1];

    private int _hint;

    private void Add(Vec2 p)
    {
        if (Pts.Count > 0)
        {
            double d = Vec2.Dist(Pts[^1], p);
            if (d < 1e-6) return;
            Cum.Add(Cum[^1] + d);
        }
        else Cum.Add(0);
        Pts.Add(p);
    }

    private void Bezier(Vec2 p0, Vec2 c1, Vec2 c2, Vec2 p1, int n)
    {
        for (int t = 1; t <= n; t++)
        {
            double u = t / (double)n, w = 1 - u;
            Add(w * w * w * p0 + 3 * w * w * u * c1 + 3 * w * u * u * c2 + u * u * u * p1);
        }
    }

    public static Path Build(City city, IReadOnlyList<int> nodes)
    {
        var path = new Path();
        path.NodeSeq.AddRange(nodes);
        Vec2 prevEnd = default;
        Vec2 prevDir = default;
        double prevExt = 0;
        for (int k = 0; k + 1 < nodes.Count; k++)
        {
            var a = city.Nodes[nodes[k]];
            var b = city.Nodes[nodes[k + 1]];
            var edge = city.EdgeBetween(a.Id, b.Id)!;
            var d = (b.Pos - a.Pos).Normalized;
            var r = d.Right;
            double off = edge.DriveOff;
            // A turn starts before the junction box and ends after it, so the car follows a real radius
            // instead of pivoting inside the box: a little for a right turn (the kerb corner is close),
            // more room for a left turn. Roundabouts are driven round from the edge of their box.
            double extIn = prevExt;
            double extOut = 0;
            if (k + 2 < nodes.Count && !b.Roundabout && !b.Bend)
            {
                var dn = (city.Nodes[nodes[k + 2]].Pos - b.Pos).Normalized;
                if (Vec2.Dot(d, dn) < 0.5) extOut = Vec2.Cross(d, dn) > 0 ? RightTurnExt : LeftTurnExt;
            }
            var start = a.Pos + d * (a.Box + extIn) + r * off;
            var end = b.Pos - d * (b.Box + extOut) + r * off;

            if (k == 0) path.Add(a.Pos + d * a.Box + r * off);
            else
            {
                var stop = path.Stops[^1];
                const int n = 16;
                if (a.Roundabout)
                {
                    path.RingCurve(a, prevEnd, prevDir, start, d, city.EdgeBetween(nodes[k - 1], a.Id)!.DriveOff, off);
                    stop.Radius = City.RingLaneOf(a) * 0.85;
                }
                else if (Vec2.Dot(prevDir, d) > 0.9)
                {
                    for (int t = 1; t <= n; t++) path.Add(Vec2.Lerp(prevEnd, start, t / (double)n));
                }
                else
                {
                    // Curve through the junction: a cubic close to a circular arc, tangent at both ends.
                    // The corner: where the line coming in meets the line going out.
                    double den = Vec2.Cross(prevDir, d);
                    var corner = Math.Abs(den) < 1e-6 ? (prevEnd + start) * 0.5 : prevEnd + prevDir * (Vec2.Cross(start - prevEnd, d) / den);
                    double l1 = Vec2.Dist(prevEnd, corner), l2 = Vec2.Dist(corner, start);
                    const double kappa = 0.5523;
                    path.Bezier(prevEnd, prevEnd + prevDir * (l1 * kappa), start - d * (l2 * kappa), start, n);
                    stop.Radius = Math.Min(l1, l2);
                }
                stop.DirOut = d;
                stop.EdgeOut = edge.Id;
                stop.ExitS = path.Length;
            }
            double s0 = path.Length;
            // Single-lane section: move to the middle of the road for it.
            if (edge.HasNarrow)
            {
                double n0 = a.Id == edge.A ? edge.Narrow0 : edge.Length - edge.Narrow1;
                double n1 = a.Id == edge.A ? edge.Narrow1 : edge.Length - edge.Narrow0;
                Vec2 P(double s, double lat) => a.Pos + d * s + r * lat;
                path.Add(P(n0 - 12, off));
                double enter = path.Length + 12;
                double mid = a.Id == edge.A ? edge.NarrowLat : -edge.NarrowLat;
                path.Add(P(n0 - 1, mid));
                path.Add(P(n1 + 1, mid));
                double exit = path.Length;
                path.Add(P(n1 + 12, off));
                path.Narrows.Add(new PathNarrow { Edge = edge.Id, FromNode = a.Id, EnterS = enter, ExitS = exit, Priority = edge.PriorityFrom == a.Id });
            }
            path.Add(end);
            path.Spans.Add(new PathSpan { S0 = s0, S1 = path.Length + extOut, Edge = edge.Id, FromNode = a.Id, StartOffset = extIn });

            if (k + 2 < nodes.Count)
            {
                // The box starts extOut metres further on, where the (nearly straight) start of the curve reaches it.
                double box = path.Length + extOut;
                path.Stops.Add(new PathStop
                {
                    Node = b.Id, BoxS = box, StopS = box - 1.0, TurnStartS = path.Length,
                    DirIn = d, EdgeIn = edge.Id, Roundabout = b.Roundabout
                });
            }
            prevEnd = end; prevDir = d; prevExt = extOut;
        }
        return path;
    }

    /// <summary>Into the roundabout, round the ring (island on the left) and out, all smooth.</summary>
    private void RingCurve(Node n, Vec2 from, Vec2 dirIn, Vec2 to, Vec2 dirOut, double offIn, double offOut)
    {
        var c = n.Pos;
        double R = City.RingLaneOf(n), lead = 0.42 * Math.Min(1, City.RingLane / R);
        double thIn = (City.RingEntry(n, dirIn, offIn) - c).Angle - lead;     // the ring runs towards decreasing angles
        double thOut = (City.RingExit(n, dirOut, offOut) - c).Angle + lead;
        double sweep = thIn - thOut;
        while (sweep < 0.25) sweep += 2 * Math.PI;
        while (sweep > 2 * Math.PI + 0.25) sweep -= 2 * Math.PI;
        Vec2 OnRing(double th) => c + new Vec2(Math.Cos(th), Math.Sin(th)) * R;
        Vec2 Tan(double th) => new(Math.Sin(th), -Math.Cos(th));
        var p1 = OnRing(thIn);
        double l = Vec2.Dist(from, p1) * 0.45;
        Bezier(from, from + dirIn * l, p1 - Tan(thIn) * l, p1, 10);
        int steps = Math.Max(4, (int)(sweep / 0.12));
        for (int k = 1; k <= steps; k++) Add(OnRing(thIn - sweep * k / steps));
        var p2 = OnRing(thOut);
        l = Vec2.Dist(p2, to) * 0.45;
        Bezier(p2, p2 + Tan(thOut) * l, to - dirOut * l, to, 10);
    }

    public const double RightTurnExt = 1.5, LeftTurnExt = 1.2;

    /// <summary>Smoothed heading at s: the chord over a short window, so it turns gradually through curves.</summary>
    public Vec2 HeadingAt(double s, double half)
    {
        var (p0, d0) = Sample(Math.Max(0, s - half));
        var (p1, _) = Sample(Math.Min(Length, s + half));
        var c = p1 - p0;
        return c.Length > 0.05 ? c.Normalized : d0;
    }

    /// <summary>Curvature every 3.5 m, filled in as it is asked for (see Simulation.CurvatureAt).</summary>
    public readonly List<float> Bends = new();

    public (Vec2 pos, Vec2 dir) Sample(double s)
    {
        if (Pts.Count == 1) return (Pts[0], new Vec2(1, 0));
        s = MathUtil.Clamp(s, 0, Length);
        int i = _hint;
        if (i >= Cum.Count - 1) i = Cum.Count - 2;
        while (i > 0 && Cum[i] > s) i--;
        while (i < Cum.Count - 2 && Cum[i + 1] < s) i++;
        _hint = i;
        double seg = Cum[i + 1] - Cum[i];
        double t = seg < 1e-9 ? 0 : (s - Cum[i]) / seg;
        var dir = (Pts[i + 1] - Pts[i]).Normalized;
        return (Vec2.Lerp(Pts[i], Pts[i + 1], t), dir);
    }

    public PathSpan? SpanAt(double s)
    {
        foreach (var sp in Spans) if (s >= sp.S0 - 0.01 && s <= sp.S1 + 0.01) return sp;
        return null;
    }

    public PathStop? NextStop(double s)
    {
        foreach (var st in Stops) if (st.BoxS > s - 0.5) return st;
        return null;
    }

    public PathStop? StopContaining(double s)
    {
        foreach (var st in Stops) if (s >= st.BoxS && s <= st.ExitS) return st;
        return null;
    }
}
