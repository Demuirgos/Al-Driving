using System.Runtime.InteropServices;

namespace ElDriving.Sim;

/// <summary>
/// The drive as recorded for the debrief replay (wwwroot/js/drive/replay.js): five frames a second of the learner's car and
/// the road users around it, on the same clock as the events, and the plan of the roads driven through. The replay draws
/// the plan as it is (straight roads between junctions, like the 2D map), which needs nothing streamed from the world.
/// </summary>
public sealed partial class Simulation
{
    public const double ReplayStep = 0.2;
    private const int ReplayMaxFrames = 9000;   // 30 minutes
    private double _replayAt = -1;
    private int _replayFrames;
    private readonly List<float> _replay = new(1 << 16);
    private readonly HashSet<int> _replayEdges = new();
    private int _replayNodeA = -2, _replayNodeB = -2;

    public int ReplayFrames => _replayFrames;

    private void RecordReplay()
    {
        if (Time - _replayAt < ReplayStep - 1e-6 || _replayFrames >= ReplayMaxFrames) return;
        _replayAt = Time;
        _replayFrames++;
        if (Nav.Edge >= 0) _replayEdges.Add(Nav.Edge);
        // The roads that meet at the junctions behind and ahead, so the replay shows where else one could have gone.
        if (Nav.From != _replayNodeA || Nav.Toward != _replayNodeB)
        {
            (_replayNodeA, _replayNodeB) = (Nav.From, Nav.Toward);
            foreach (int n in new[] { Nav.From, Nav.Toward })
                if (n >= 0) foreach (int e in City.Nodes[n].Edges) _replayEdges.Add(e);
        }
        var p = Player;
        var r = _replay;
        int flags = (p.Braking ? 1 : 0) | (p.Lights ? 2 : 0) | (p.Hazard ? 4 : 0) | (p.U < -0.1 ? 8 : 0);
        r.Add((float)Time); r.Add((float)p.Pos.X); r.Add((float)p.Pos.Y); r.Add((float)p.Angle);
        r.Add((float)MathUtil.Kmh(p.U)); r.Add(CurrentLimit); r.Add(p.Signal); r.Add(flags);
        int countAt = r.Count;
        r.Add(0); r.Add(0);
        int nv = 0, np = 0;
        foreach (var v in Vehicles)
        {
            if (v.Done || Vec2.Dist(v.Pos, p.Pos) > 70) continue;
            r.Add((float)v.Pos.X); r.Add((float)v.Pos.Y); r.Add((float)v.Heading.Angle);
            r.Add((float)v.Length); r.Add((float)v.Width); r.Add((int)v.Kind);
            nv++;
        }
        foreach (var q in Pedestrians)
        {
            if (q.State == PedState.Done || Vec2.Dist(q.Pos, p.Pos) > 50) continue;
            r.Add((float)q.Pos.X); r.Add((float)q.Pos.Y); r.Add(q.Animal ? 2 : q.Child ? 1 : 0);
            np++;
        }
        r[countAt] = nv; r[countAt + 1] = np;
    }

    /// <summary>
    /// The recording as float32: frame count, edge count, node count; then per edge ax, ay, bx, by, half width, one-way;
    /// per node x, y, half box, roundabout; then the frames one after the other: t, x, y, angle, km/h, limit, signal,
    /// flags (1 braking, 2 lights, 4 hazards, 8 reversing), vehicle count, pedestrian count, then per vehicle x, y,
    /// angle, length, width, kind and per pedestrian x, y, kind (0 adult, 1 child, 2 animal).
    /// </summary>
    public byte[] ReplayBytes()
    {
        var edges = _replayEdges.Select(id => City.Edges[id]).ToList();
        var nodes = edges.SelectMany(e => new[] { e.A, e.B }).Distinct().Select(id => City.Nodes[id]).ToList();
        var all = new List<float>(_replay.Count + edges.Count * 6 + nodes.Count * 4 + 3) { _replayFrames, edges.Count, nodes.Count };
        foreach (var e in edges)
        {
            var a = City.Nodes[e.A].Pos; var b = City.Nodes[e.B].Pos;
            all.Add((float)a.X); all.Add((float)a.Y); all.Add((float)b.X); all.Add((float)b.Y); all.Add((float)e.Half); all.Add(e.OneWay);
        }
        foreach (var n in nodes)
        {
            all.Add((float)n.Pos.X); all.Add((float)n.Pos.Y); all.Add((float)n.Box); all.Add(n.Roundabout ? 1 : 0);
        }
        all.AddRange(_replay);
        return MemoryMarshal.AsBytes(CollectionsMarshal.AsSpan(all)).ToArray();
    }
}
