using System.Runtime.InteropServices;

namespace ElDriving.Sim;

/// <summary>
/// The drive as recorded for the debrief replay (wwwroot/js/drive/replay.js): five frames a second of the learner's car and
/// the road users around it, on the same clock as the events; the roads driven through as they are built (zone, lanes,
/// central reservation, verges, crossings, bumps, cameras, toll plazas, bridges and tunnels); and the buildings that stood
/// along them. The replay draws all that by itself, without the city: a drive file can be watched anywhere.
/// </summary>
public sealed partial class Simulation
{
    public const double ReplayStep = 0.2;
    private const int ReplayMaxFrames = 9000;   // 30 minutes
    /// <summary>The recording's layout: its version (written as minus it, first), and the numbers per road, junction and building.</summary>
    public const int ReplayVersion = 2, ReplayHeader = 5, ReplayEdgeSize = 20, ReplayNodeSize = 6, ReplayBuildingSize = 8;
    /// <summary>Buildings this far from the car (m, to their nearest corner) are kept for the replay.</summary>
    private const double ReplaySceneryRadius = 50;
    private double _replayAt = -1;
    private int _replayFrames;
    private readonly List<float> _replay = new(1 << 16);
    private readonly HashSet<int> _replayEdges = new();
    private readonly HashSet<Building> _replayBuildings = new();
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
        if (_replayFrames % 5 == 1) RecordBuildings(p.Pos);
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

    /// <summary>Once a second: the buildings near the car, from the regions loaded round it anyway.</summary>
    private void RecordBuildings(Vec2 at)
    {
        var (ri, rj) = City.RegionAt(at);
        for (int dj = -1; dj <= 1; dj++)
            for (int di = -1; di <= 1; di++)
                foreach (var b in City.GetRegion(ri + di, rj + dj).Buildings)
                {
                    var centre = new Vec2(b.X + b.W / 2, b.Y + b.H / 2);
                    if (Vec2.Dist(centre, at) - Math.Sqrt(b.W * b.W + b.H * b.H) / 2 < ReplaySceneryRadius) _replayBuildings.Add(b);
                }
    }

    /// <summary>
    /// The recording as float32. Header: -ReplayVersion, frame count, road count, junction count, building count.
    /// Per road (ReplayEdgeSize): ax, ay, bx, by, half width, one-way, zone, lanes each way, centre of the outer lane,
    /// pavement or verge width, half width of the central reservation, speed limit, then where along it (m from A, -1 when
    /// none) the zebra crossing, the speed bump and the speed camera are, the camera's side (1 it watches what leaves A, 2
    /// what leaves B), where the toll plaza is, the structure (see <see cref="Structure"/>), flags (1 no overtaking, 2 slip
    /// road, 4 bus lane, 8 cycle lane, 16 school, 32 road works), 0.
    /// Per junction (ReplayNodeSize): x, y, half box, roundabout, control (see <see cref="NodeControl"/>), zone.
    /// Per building (ReplayBuildingSize): x, y, width, depth, colour, kind, floors, angle, as the world gives them.
    /// Then the frames one after the other: t, x, y, angle, km/h, limit, signal, flags (1 braking, 2 lights, 4 hazards,
    /// 8 reversing), vehicle count, pedestrian count, then per vehicle x, y, angle, length, width, kind and per pedestrian
    /// x, y, kind (0 adult, 1 child, 2 animal).
    /// Version 1 (files sent before) had no version: frame count, road count, junction count; roads of six numbers
    /// (ax, ay, bx, by, half width, one-way), junctions of four (x, y, half box, roundabout), no buildings.
    /// </summary>
    public byte[] ReplayBytes()
    {
        var edges = _replayEdges.Select(id => City.Edges[id]).ToList();
        var nodes = edges.SelectMany(e => new[] { e.A, e.B }).Distinct().Select(id => City.Nodes[id]).ToList();
        var all = new List<float>(_replay.Count + edges.Count * ReplayEdgeSize + nodes.Count * ReplayNodeSize + _replayBuildings.Count * ReplayBuildingSize + ReplayHeader)
            { -ReplayVersion, _replayFrames, edges.Count, nodes.Count, _replayBuildings.Count };
        static float At(double s) => double.IsNaN(s) ? -1 : (float)s;
        foreach (var e in edges)
        {
            var a = City.Nodes[e.A].Pos; var b = City.Nodes[e.B].Pos;
            int flags = (e.NoOvertake ? 1 : 0) | (e.Slip ? 2 : 0) | (e.BusLane ? 4 : 0) | (e.CycleLane ? 8 : 0) | (e.School ? 16 : 0) | (e.Works ? 32 : 0);
            all.AddRange([
                (float)a.X, (float)a.Y, (float)b.X, (float)b.Y, (float)e.Half, e.OneWay, (int)e.Zone, e.Lanes, (float)e.LaneOff,
                (float)e.Shoulder, (float)e.Median, e.SpeedLimit, At(e.CrosswalkS), At(e.BumpS), At(e.CameraS),
                e.CameraFrom == e.A ? 1 : e.CameraFrom == e.B ? 2 : 0, At(e.TollS), (int)e.Structure, flags, 0]);
        }
        foreach (var n in nodes)
            all.AddRange([(float)n.Pos.X, (float)n.Pos.Y, (float)n.Box, n.Roundabout ? 1 : 0, (int)n.Control, (int)n.Zone]);
        foreach (var b in _replayBuildings)
            all.AddRange([(float)b.X, (float)b.Y, (float)b.W, (float)b.H, b.Color, b.Kind, b.Floors, (float)b.Angle]);
        all.AddRange(_replay);
        return MemoryMarshal.AsBytes(CollectionsMarshal.AsSpan(all)).ToArray();
    }
}
