using System.Text.Json;
using System.Text.Json.Serialization;

namespace ElDriving.Sim;

/// <summary>What the renderer needs once: constants and sign artwork.</summary>
public sealed class WorldDto
{
    public double RoadHalf { get; set; }
    public double BoxHalf { get; set; }
    public double Sidewalk { get; set; }
    public double CwHalf { get; set; }
    public double Block { get; set; }
    public int RegionSize { get; set; }
    public double RingIn { get; set; }
    public double RingOut { get; set; }
    public double NarrowHalf { get; set; }
    public int TaxiColor { get; set; }
    public int Seed { get; set; }
    /// <summary>0 morning rush, 1 midday, 2 evening rush, 3 quiet Sunday.</summary>
    public int Tod { get; set; }
    public double StartX { get; set; }
    public double StartY { get; set; }
    public double PlayerLength { get; set; }
    public double PlayerWidth { get; set; }
    public int PlayerCarModel { get; set; }
    /// <summary>Transmission: 0 automatic, 1 manual, 2 manual with a clutch pedal (the cockpit draws the lever and pedals to match).</summary>
    public int PlayerGearbox { get; set; }
    /// <summary>Hour on the clock at the start, and whether it runs (day–night cycle, ClockRate times real time).</summary>
    public double Hour { get; set; }
    public bool Cycle { get; set; }
    public double ClockRate { get; set; }
    /// <summary>The weather chosen for the drive (see WeatherKind).</summary>
    public int Weather { get; set; }
    /// <summary>How the plan is bent into the world (see <see cref="Warp"/>).</summary>
    public double[] Warp { get; set; } = [];
    public Dictionary<string, string> SignSvgs { get; set; } = new();
}

/// <summary>One region of the endless world: its roads (plus a one-block margin of neighbours) and what stands along them.</summary>
public sealed class RegionDto
{
    public int Ri { get; set; }
    public int Rj { get; set; }
    /// <summary>id, x, y, control, majorH, degree, z, box, ring, zone, i, j, bend, bcx, bcy, used, settlement,
    /// height of the road along x and of the one along y, crossing on two levels, buried (middle of a tunnel)</summary>
    public double[][] Nodes { get; set; } = [];
    /// <summary>id, A, B, ax, ay, bx, by, oneWay, limit, school, crosswalkS, horizontal, zone, half, laneOffFor, lanes, shoulder,
    /// noOvertake, narrow0, narrow1, priorityFrom, slip, median, structure</summary>
    public double[][] Edges { get; set; } = [];
    /// <summary>x, y, w, h, colour, kind, floors</summary>
    public double[][] Buildings { get; set; } = [];
    public SignDto[] Signs { get; set; } = [];
    /// <summary>Parked cars: x, y, angle, colour.</summary>
    public double[][] Parked { get; set; } = [];
    /// <summary>Landscape of each block of the region plus a one-block ring around it (10 x 10, row by row from
    /// block (i0 - 1, j0 - 1)): 0 town, 1 countryside, 2 mountain, 3 motorway.</summary>
    public int[] Cells { get; set; } = [];
    /// <summary>Settlement class of the same blocks (0 none .. 4 big city): the paved town floor.</summary>
    public int[] Urban { get; set; } = [];
    /// <summary>What fills the same blocks (see CellFeature), and how high a park rises in the middle, m.</summary>
    public int[] Features { get; set; } = [];
    public double[] Hills { get; set; } = [];
    public string Name { get; set; } = "";
    /// <summary>Car parks: origin x, y, U x, y, V x, y, LU, LV, gate u, driveway depth; then the bays as x, y, angle triples.</summary>
    public double[][] Lots { get; set; } = [];
}

public sealed class SignDto
{
    public double X { get; set; }
    public double Y { get; set; }
    public string C { get; set; } = "";
    public double R { get; set; }
    public int N { get; set; } = -1;
}

public sealed class FrameDto
{
    public double T { get; set; }
    public double[] P { get; set; } = [];
    public double[] V { get; set; } = [];
    public double[] Ped { get; set; } = [];
    /// <summary>Puddles and sand drifts near the player (see RoadPatch), sent only when the set changes.</summary>
    public double[]? Sp { get; set; }
    public double[] L { get; set; } = [];
    public double[] R { get; set; } = [];
    public double[] D { get; set; } = [];
    /// <summary>Hour of the day.</summary>
    public double H { get; set; }
    /// <summary>Damaged vehicles (0 = the learner): id, version, dent count, then x, y, depth per dent.</summary>
    public double[] Dm { get; set; } = [];
    /// <summary>Damaged parked cars: x, y, angle, colour, version, dent count, then x, y, depth per dent.</summary>
    public double[] Pd { get; set; } = [];
    /// <summary>Parking task: kind (0 none, 1 bay, 2 kerb), x, y, angle, length, width.</summary>
    public double[] Pk { get; set; } = [];
    /// <summary>Weather: kind, rain, fog, dust, wind, wetness, visibility (m), last lightning (s), wind angle, time.</summary>
    public double[] W { get; set; } = [];
    /// <summary>Guided drive: 1 while time stands still (question, countdown, verdict).</summary>
    public int Fz { get; set; }
    /// <summary>Guided drive: the road user the question is about: x, y, height (m).</summary>
    public double[] Mk { get; set; } = [];
    /// <summary>Guided drive: a railway or tram line, see <see cref="Track.Frame"/>.</summary>
    public double[] Rw { get; set; } = [];
    /// <summary>Speed cameras, the radar and the toll barriers, see Simulation.RoadsideFrame.</summary>
    public double[] Rs { get; set; } = [];
}

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(WorldDto))]
internal partial class SimJsonContext : JsonSerializerContext;

public sealed partial class Simulation
{
    /// <param name="signSvg">Optional: returns the inner SVG markup of a sign code, so the map shows the same artwork as the lessons.</param>
    public string WorldJson(Func<string, string>? signSvg = null)
    {
        var dto = new WorldDto
        {
            RoadHalf = City.RoadHalf, BoxHalf = City.BoxHalf, Sidewalk = City.Sidewalk, CwHalf = City.CrosswalkHalf,
            Block = City.Block, RegionSize = City.RS, RingIn = City.RingIn, RingOut = City.RingOut, NarrowHalf = City.NarrowHalf,
            TaxiColor = TaxiColor, Seed = City.Seed, Tod = Config.TimeOfDay, StartX = Player.Pos.X, StartY = Player.Pos.Y,
            PlayerLength = Player.Length, PlayerWidth = Player.Width, PlayerCarModel = (int)Player.Model, PlayerGearbox = (int)Player.Transmission,
            Hour = SolarHour, Cycle = Config.DayNight, ClockRate = ClockRate, Weather = Config.Weather,
            Warp = Warp.Parameters
        };
        if (signSvg != null)
            foreach (var code in City.SignCodes) dto.SignSvgs[code] = signSvg(code);
        return JsonSerializer.Serialize(dto, SimJsonContext.Default.WorldDto);
    }

    /// <summary>A node's row; a junction of a grown town (or a gate into one) adds: 1, curve radius, half width in the curve,
    /// the neighbours along the road through (count, ids), its roads (count, ids), the outline of its paved area (count, x, y...).</summary>
    private static double[] NodeRow(Node n)
    {
        var row = GridNodeRow(n);
        if (!n.Org) return row;
        var all = new List<double>(row) { 1, Math.Round(n.BendRadius, 2), n.BendHalf, n.Main?.Count ?? 0 };
        if (n.Main != null) foreach (var m in n.Main) all.Add(m);
        all.Add(n.Edges.Count); foreach (var e in n.Edges) all.Add(e);
        all.Add(n.Hull?.Length ?? 0);
        if (n.Hull != null) foreach (var p in n.Hull) { all.Add(Math.Round(p.X, 2)); all.Add(Math.Round(p.Y, 2)); }
        return all.ToArray();
    }

    private static double[] GridNodeRow(Node n) => new double[]
    {
        n.Id, n.Pos.X, n.Pos.Y, (int)n.Control, n.MajorHorizontal ? 1 : 0, n.Degree, Math.Round(n.Z, 2), n.Box, n.Roundabout ? 1 : 0,
        (int)n.Zone, n.I, n.J, n.Bend ? 1 : 0, Math.Round(n.BendCenter.X, 2), Math.Round(n.BendCenter.Y, 2), n.Used ? 1 : 0, (int)n.Settlement,
        Math.Round(n.ZH, 2), Math.Round(n.ZV, 2), n.Crossing ? 1 : 0, n.Buried ? 1 : 0
    };

    private double[] EdgeRow(Edge e)
    {
        var a = City.Nodes[e.A].Pos; var b = City.Nodes[e.B].Pos;
        return new double[]
        {
            e.Id, e.A, e.B, a.X, a.Y, b.X, b.Y, e.OneWay, e.SpeedLimit, e.School ? 1 : 0, e.HasCrosswalk ? e.CrosswalkS : -1, e.Horizontal ? 1 : 0,
            (int)e.Zone, e.Half, e.LaneOffsetFor, e.Lanes, e.Shoulder, e.NoOvertake ? 1 : 0,
            e.HasNarrow ? e.Narrow0 : -1, e.HasNarrow ? e.Narrow1 : -1, e.PriorityFrom, e.Slip ? 1 : 0, e.Median, (int)e.Structure, City.RailKind(e), e.BusLane ? 1 : e.CycleLane ? 2 : 0,
            e.Works ? 1 : 0, e.NarrowLat,
            // 28.. a speed bump, a camera (and the node whose traffic it watches), a toll plaza: -1 when none
            e.HasBump ? Math.Round(e.BumpS, 2) : -1, e.HasCamera ? Math.Round(e.CameraS, 2) : -1, e.CameraFrom, e.Toll ? Math.Round(e.TollS, 2) : -1
        };
    }

    /// <summary>
    /// A region for the renderer (it asks for the ones around the driver and drops them behind), as raw numbers like a frame:
    /// region, name, blocks, then each table as its number of rows and, for every row, its length and values (readRegion in frame.js).
    /// </summary>
    public byte[] RegionBytes(int ri, int rj)
    {
        var rc = City.GetRegion(ri, rj);
        int i0 = ri * City.RS, j0 = rj * City.RS;
        var nodes = new List<double[]>();
        var edges = new List<double[]>();
        for (int j = j0 - 1; j <= j0 + City.RS; j++)
            for (int i = i0 - 1; i <= i0 + City.RS; i++)
            {
                nodes.Add(NodeRow(City.NodeAt(i, j)));
                for (int dir = 0; dir < 2; dir++)
                    if (City.EdgeExists(i, j, dir)) edges.Add(EdgeRow(City.Edges[City.EdgeIdOf(i, j, dir)]));
            }
        // A grown town: its junctions and roads in and near the region, and its blocks (what each is) for the ground.
        var (gNodes, gEdges, places) = City.GrownNear(ri, rj);
        foreach (var n in gNodes) nodes.Add(NodeRow(n));
        foreach (var e in gEdges) edges.Add(EdgeRow(e));
        const int W = City.RS + 2;
        var cells = new int[W * W];
        var urban = new int[W * W];
        var features = new int[W * W];
        var hills = new double[W * W];
        for (int cj = 0; cj < W; cj++)
            for (int ci = 0; ci < W; ci++)
            {
                int bi = i0 - 1 + ci, bj = j0 - 1 + cj;
                cells[cj * W + ci] = (int)City.CellZone(bi, bj);
                var (feature, hill) = City.FeatureAt(bi, bj);
                features[cj * W + ci] = (int)feature; hills[cj * W + ci] = Math.Round(hill, 2);
                urban[cj * W + ci] = City.IsUrban(bi, bj) && City.IsUrban(bi + 1, bj + 1) && City.IsUrban(bi + 1, bj) && City.IsUrban(bi, bj + 1)
                    ? (int)City.UrbanAt(bi, bj) : 0;
            }
        var dto = new RegionDto
        {
            Ri = ri, Rj = rj, Nodes = nodes.ToArray(), Edges = edges.ToArray(), Cells = cells, Urban = urban, Features = features, Hills = hills,
            Name = City.RegionSettlement(ri, rj) != Settlement.None ? City.SettlementName(i0, j0) : "",
            Buildings = rc.Buildings.Select(b => new double[] { Math.Round(b.X, 2), Math.Round(b.Y, 2), Math.Round(b.W, 2), Math.Round(b.H, 2), b.Color, b.Kind, b.Floors, Math.Round(b.Angle, 4) }).ToArray(),
            Signs = rc.Signs.Select(s => new SignDto { X = Math.Round(s.X, 2), Y = Math.Round(s.Y, 2), C = s.Code, R = Math.Round(s.Rot, 4), N = s.Node }).ToArray(),
            Parked = rc.Parked.Select(p => new double[] { Math.Round(p.X, 2), Math.Round(p.Y, 2), Math.Round(p.Angle, 3), p.Color }).ToArray(),
            Lots = rc.Lots.Select(l => new double[] { l.Origin.X, l.Origin.Y, l.U.X, l.U.Y, l.V.X, l.V.Y, Math.Round(l.LU, 2), Math.Round(l.LV, 2), Math.Round(l.GateU, 2), l.Sidewalk }
                .Concat(l.Bays.SelectMany(b => new[] { Math.Round(b.X, 2), Math.Round(b.Y, 2), Math.Round(b.Angle, 4) })).ToArray()).ToArray()
        };
        var all = new List<double>(4096) { ri, rj };
        void Text(string s) { all.Add(s.Length); foreach (char c in s) all.Add(c); }
        void Table(double[][] rows) { all.Add(rows.Length); foreach (var r in rows) { all.Add(r.Length); all.AddRange(r); } }
        Text(dto.Name);
        all.Add(cells.Length);
        foreach (int c in cells) all.Add(c);
        foreach (int c in urban) all.Add(c);
        foreach (int c in features) all.Add(c);
        all.AddRange(hills);
        Table(dto.Nodes); Table(dto.Edges); Table(dto.Buildings); Table(dto.Parked); Table(dto.Lots);
        all.Add(dto.Signs.Length);
        foreach (var s in dto.Signs) { all.Add(s.X); all.Add(s.Y); all.Add(s.R); all.Add(s.N); Text(s.C); }
        // Grown towns: the outlines of their parks, and of their blocks with what fills each (StreetNet.Ward).
        Table(rc.Parks.Select(p => p.SelectMany(q => new[] { Math.Round(q.X, 2), Math.Round(q.Y, 2) }).ToArray()).ToArray());
        Table(places.ToArray());
        return System.Runtime.InteropServices.MemoryMarshal.AsBytes(System.Runtime.InteropServices.CollectionsMarshal.AsSpan(all)).ToArray();
    }

    /// <summary>A region for the full map, as raw numbers (see <see cref="City.MapOf"/> and overview.js).</summary>
    public byte[] MapBytes(int ri, int rj) => System.Runtime.InteropServices.MemoryMarshal.AsBytes<double>(City.MapOf(ri, rj)).ToArray();

    private readonly List<double> _buf = new(512);

    /// <summary>1 ABS, 2 stability control, 4 retarder, 8 stalled, 16 fallen, 32 aquaplaning, 64 low air, 128 hot brakes, 256 gear refused, 512 has ABS/air gauges.</summary>
    private int MachineFlags()
    {
        var p = Player;
        return (Time - p.AbsAt < 0.4 ? 1 : 0) | (Time - p.EscAt < 0.4 ? 2 : 0) | (p.Retarder ? 4 : 0) | (p.Stalled ? 8 : 0) | (p.Fallen ? 16 : 0)
            | (p.Aquaplaning ? 32 : 0) | (p.Profile.AirBrakes && p.Air < 5 ? 64 : 0) | (p.BrakeFade > 0.05 ? 128 : 0) | (Time - p.GrindAt < 0.4 ? 256 : 0)
            | (p.Profile.AirBrakes ? 512 : 0);
    }

    /// <summary>
    /// This frame's road users, lights and weather for the renderers, as raw numbers: text would take longer to write and read than the
    /// simulation itself. Layout (doubles): time, hour, frozen, then each list as its length and its values (wwwroot/js/drive/frame.js).
    /// </summary>
    public byte[] FrameBytes()
    {
        var f = BuildFrame();
        double[]?[] lists = [f.P, f.V, f.Ped, f.Sp, f.L, f.R, f.D, f.Dm, f.Pd, f.Pk, f.W, f.Mk, f.Rw, f.Rs];
        int n = 3;
        foreach (var l in lists) n += 1 + (l?.Length ?? 0);
        var bytes = new byte[n * sizeof(double)];
        var all = System.Runtime.InteropServices.MemoryMarshal.Cast<byte, double>(bytes.AsSpan());
        all[0] = f.T; all[1] = f.H; all[2] = f.Fz;
        int at = 3;
        foreach (var l in lists)
        {
            all[at++] = l?.Length ?? -1;
            if (l == null) continue;
            l.CopyTo(all[at..]);
            at += l.Length;
        }
        return bytes;
    }

    /// <summary>The route as drawn: along the centre of the lane to drive in (Path, as the other cars follow it), from beside the car to the destination.</summary>
    private (List<int> route, int from, Vec2 dest, bool circuit, List<Vec2> pts, List<double> cum)? _routeLine;

    /// <summary>Writes the route line to _buf: x, y pairs. Only the first point moves from frame to frame. False when the car is not on the route's road.</summary>
    private bool RouteLine()
    {
        if (Nav.Edge < 0 || Route.Count == 0 && OnCircuit) return false;
        if (Route.Count > 0 && Route[0] != Nav.Toward) return false;
        var L = _routeLine;
        if (L is not { } l || !ReferenceEquals(l.route, Route) || l.from != Nav.From || l.dest != DestPoint || l.circuit != OnCircuit)
        {
            var seq = new List<int> { Nav.From };
            if (Route.Count == 0) seq.Add(Nav.Toward);
            else seq.AddRange(Route);
            if (!OnCircuit && Route.Count > 0) seq.Add(DestExitNode(Route[^1]));
            for (int k = 0; k + 1 < seq.Count; k++) if (seq[k] < 0 || City.EdgeBetween(seq[k], seq[k + 1]) == null) return false;
            var path = Path.Build(City, seq);
            if (path.Pts.Count < 2) return false;
            // Up to the point of the last road nearest the destination, then the destination itself.
            int end = path.Pts.Count - 1;
            if (!OnCircuit)
            {
                double s0 = path.Spans.Count > 0 ? path.Spans[^1].S0 : 0, best = double.MaxValue;
                for (int i = 0; i < path.Pts.Count; i++)
                {
                    if (path.Cum[i] < s0 - 0.01) continue;
                    double d = Vec2.Dist(path.Pts[i], DestPoint);
                    if (d < best) { best = d; end = i; }
                }
                // Between that point and the next, the destination's own place along the road.
                if (end + 1 < path.Pts.Count)
                {
                    var a = path.Pts[end]; var ab = path.Pts[end + 1] - a;
                    double t = MathUtil.Clamp(Vec2.Dot(DestPoint - a, ab) / Math.Max(1e-9, Vec2.Dot(ab, ab)), 0, 1);
                    if (t > 0) { end++; path.Pts[end] = a + ab * t; path.Cum[end] = path.Cum[end - 1] + ab.Length * t; }
                }
            }
            // Thin out the curves: a point every metre and a half is plenty to draw.
            var pts = new List<Vec2>(); var cum = new List<double>();
            for (int i = 0; i <= end; i++)
            {
                if (pts.Count > 0 && i < end && path.Cum[i] - cum[^1] < 1.5) continue;
                pts.Add(path.Pts[i]); cum.Add(path.Cum[i]);
            }
            if (!OnCircuit && Vec2.Dist(pts[^1], DestPoint) > 0.3) { cum.Add(cum[^1] + Vec2.Dist(pts[^1], DestPoint)); pts.Add(DestPoint); }
            _routeLine = L = (Route, Nav.From, DestPoint, OnCircuit, pts, cum);
        }
        var (_, _, _, _, P, C) = L.Value;
        // Where the car is along the line: the nearest point of the first stretch.
        double sCar = 0, bestD = double.MaxValue;
        for (int i = 0; i + 1 < P.Count && C[i] < 400; i++)
        {
            var a = P[i]; var ab = P[i + 1] - a;
            double t = MathUtil.Clamp(Vec2.Dot(Player.Pos - a, ab) / Math.Max(1e-9, Vec2.Dot(ab, ab)), 0, 1);
            double d = Vec2.Dist(Player.Pos, a + ab * t);
            if (d < bestD) { bestD = d; sCar = C[i] + (C[i + 1] - C[i]) * t; }
        }
        int k0 = 0;
        while (k0 + 1 < P.Count && C[k0] <= sCar + 0.5) k0++;
        if (k0 > 0)
        {
            double seg = C[k0] - C[k0 - 1];
            var start = seg < 1e-9 ? P[k0] : Vec2.Lerp(P[k0 - 1], P[k0], MathUtil.Clamp((sCar - C[k0 - 1]) / seg, 0, 1));
            _buf.Add(start.X); _buf.Add(start.Y);
        }
        for (int i = k0; i < P.Count; i++) { _buf.Add(P[i].X); _buf.Add(P[i].Y); }
        return _buf.Count >= 4;
    }

    private FrameDto BuildFrame()
    {
        var f = new FrameDto
        {
            T = Time,
            P = new[] { Player.Pos.X, Player.Pos.Y, Player.Angle, Player.Speed, Player.Signal, Player.Braking ? 1 : 0, Player.Belt ? 1 : 0, Math.Round(Player.Steer, 3),
                        Math.Round(City.HeightAt(Player.Pos), 3), Math.Round(Math.Atan(City.GradeAt(Player.Pos, Player.Heading, City.LearnerAlongX)), 4), (int)CurrentZone,
                        Math.Round(Player.LongAcc, 2), Math.Round(Player.LatAcc, 2), Math.Round(Player.Rpm), Player.Gear, Math.Round(Player.Slip, 2),
                        Math.Round(Player.Throttle, 2), Math.Round(Player.V, 2), Player.Flash || Player.Lights && Player.MainBeam ? 2 : Player.Lights ? 1 : 0, Math.Round(Player.Damage.Total, 2), Player.Disabled ? 1 : 0,
                        // 21.. lean, water and sand under the wheels, warning lights, air pressure, brake heat, red line, clutch
                        Math.Round(Player.Lean, 3), Math.Round(Player.Water, 2), Math.Round(Player.Sand, 2), MachineFlags(),
                        Math.Round(Player.Air, 1), Math.Round(Player.BrakeTemp), Player.Profile.RedlineRpm, Math.Round(Player.ClutchPedal, 2),
                        // 29 hazard warning lights
                        Player.Hazard ? 1 : 0,
                        // 30 fog lamps, 31.. the warning triangle (out?, x, y, facing), 35 broken down
                        Player.FogLamps ? 1 : 0, Triangle != null ? 1 : 0, Triangle?.Pos.X ?? 0, Triangle?.Pos.Y ?? 0, Triangle?.Angle ?? 0,
                        Player.EngineFailed ? 1 : 0,
                        // 36 the body heave (m) and pitch (rad) over a speed bump
                        Math.Round(BodyHeave, 4), Math.Round(BodyPitch, 4) }
        };

        _buf.Clear();
        foreach (var v in Vehicles)
        {
            int flags = (v.Siren || v.Lightbar ? 1 : 0) | (v.Hazard ? 2 : 0) | (v.Braking ? 4 : 0) | (v.Signal < 0 ? 8 : 0) | (v.Signal > 0 ? 16 : 0) | (v.Lights ? 32 : 0);
            _buf.Add(v.Pos.X); _buf.Add(v.Pos.Y); _buf.Add(v.Heading.Angle);
            _buf.Add((int)v.Kind); _buf.Add(v.Color); _buf.Add(v.Length); _buf.Add(v.Width); _buf.Add(flags);
            _buf.Add(v.Id); _buf.Add(v.Speed);
            if (!(Vec2.Dist(v.Pos, v.GroundAt) < 0.02))   // waiting in a queue: the road has not changed
            {
                double z0 = City.HeightAt(v.Pos - v.Heading * 1.5, v.Heading), z1 = City.HeightAt(v.Pos + v.Heading * 1.5, v.Heading);
                (v.GroundZ, v.GroundSlope, v.GroundAt) = ((z0 + z1) / 2, Math.Atan((z1 - z0) / 3), v.Pos);
            }
            _buf.Add(v.GroundZ); _buf.Add(v.GroundSlope);
            _buf.Add(v.Acc); _buf.Add(v.LatAccel);
            _buf.Add((int)v.Model);
        }
        AddGhostRow(_buf);
        f.V = _buf.ToArray();

        _buf.Clear();
        foreach (var p in Pedestrians)
        {
            _buf.Add(p.Pos.X); _buf.Add(p.Pos.Y); _buf.Add(p.Color); _buf.Add(p.Child ? 1 : 0);
            _buf.Add(p.Heading.Angle); _buf.Add(p.Gait > 0.05 ? 1 : p.State == PedState.Waiting ? 2 : 0);
            _buf.Add(p.Id); _buf.Add(p.Outfit); _buf.Add(p.Pace);
            if (!(Vec2.Dist(p.Pos, p.GroundAt) < 0.02)) (p.GroundZ, p.GroundAt) = (City.HeightAt(p.Pos), p.Pos);
            _buf.Add(p.GroundZ);
        }
        f.Ped = _buf.ToArray();

        _buf.Clear();
        var h = new Vec2(1, 0); var vdir = new Vec2(0, 1);
        foreach (var n in City.LoadedLights)
        {
            if (Math.Abs(n.Pos.X - Player.Pos.X) > 450 || Math.Abs(n.Pos.Y - Player.Pos.Y) > 450) continue;
            _buf.Add(n.Id);
            if (City.Directed?.Node == n.Id) { _buf.Add(3); _buf.Add(3); }   // flashing amber while an officer directs the traffic
            else { _buf.Add((int)City.LightFor(n, h, Time)); _buf.Add((int)City.LightFor(n, vdir, Time)); }
        }
        f.L = _buf.ToArray();

        _buf.Clear();
        if (!RouteLine())
        {
            _buf.Clear();
            _buf.Add(Player.Pos.X); _buf.Add(Player.Pos.Y);
            foreach (var r in Route) { var rp = City.Nodes[r].Pos; _buf.Add(rp.X); _buf.Add(rp.Y); }
            if (!OnCircuit) { _buf.Add(DestPoint.X); _buf.Add(DestPoint.Y); }
        }
        f.R = _buf.ToArray();
        f.D = OnCircuit ? [] : new[] { DestPoint.X, DestPoint.Y };   // a lap has no destination to mark
        if (Situation != null) { f.Fz = TimeStandsStill ? 1 : 0; f.Mk = MarkFrame(); }
        f.Rw = ShownRail?.Frame() ?? [];
        f.Rs = RoadsideFrame();
        f.H = Math.Round(SolarHour, 4);
        f.W = new[] { (double)(int)Weather, Math.Round(Precip, 3), Math.Round(FogLevel, 3), Math.Round(Dust, 3), Math.Round(Wind, 3),
            Math.Round(Wetness, 3), Math.Round(Visibility), Math.Round(LightningAt, 2), Math.Round(WindAngle, 3), Math.Round(Time, 2),
            Math.Round(StandingWater, 2), Math.Round(SandCover, 2) };
        f.Sp = PatchFrame();
        f.Pk = ParkTask == ParkKind.None || Waypoints.Count > 0 ? []
            : new[] { (double)(int)ParkTask, ParkPos.X, ParkPos.Y, ParkAngle, ParkLength, ParkWidth };

        _buf.Clear();
        void Dents(Damage d)
        {
            _buf.Add(d.Version); _buf.Add(d.Dents.Count);
            foreach (var dn in d.Dents) { _buf.Add(Math.Round(dn.X, 2)); _buf.Add(Math.Round(dn.Y, 2)); _buf.Add(Math.Round(dn.D, 3)); }
        }
        if (Player.Damage.Version > 0) { _buf.Add(0); Dents(Player.Damage); }
        foreach (var v in Vehicles) if (v.Damage.Version > 0) { _buf.Add(v.Id); Dents(v.Damage); }
        f.Dm = _buf.ToArray();
        _buf.Clear();
        foreach (var (pc, d) in ParkedDamage)
        {
            if (Vec2.Dist(pc.Pos, Player.Pos) > 400) continue;
            _buf.Add(pc.X); _buf.Add(pc.Y); _buf.Add(pc.Angle); _buf.Add(pc.Color); Dents(d);
        }
        f.Pd = _buf.ToArray();

        return f;
    }
}
