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
    /// <summary>Hour on the clock at the start, and whether it runs (day–night cycle, ClockRate times real time).</summary>
    public double Hour { get; set; }
    public bool Cycle { get; set; }
    public double ClockRate { get; set; }
    /// <summary>The weather chosen for the drive (see WeatherKind).</summary>
    public int Weather { get; set; }
    public Dictionary<string, string> SignSvgs { get; set; } = new();
}

/// <summary>One region of the endless world: its roads (plus a one-block margin of neighbours) and what stands along them.</summary>
public sealed class RegionDto
{
    public int Ri { get; set; }
    public int Rj { get; set; }
    /// <summary>id, x, y, control, majorH, degree, z, box, ring, zone, i, j, bend, bcx, bcy, used, settlement</summary>
    public double[][] Nodes { get; set; } = [];
    /// <summary>id, A, B, ax, ay, bx, by, oneWay, limit, school, crosswalkS, horizontal, zone, half, laneOffFor, lanes, shoulder,
    /// noOvertake, narrow0, narrow1, priorityFrom, slip, median</summary>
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
}

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(WorldDto))]
[JsonSerializable(typeof(RegionDto))]
[JsonSerializable(typeof(FrameDto))]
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
            PlayerLength = Player.Length, PlayerWidth = Player.Width, PlayerCarModel = (int)Player.Model,
            Hour = SolarHour, Cycle = Config.DayNight, ClockRate = ClockRate, Weather = Config.Weather
        };
        if (signSvg != null)
            foreach (var code in City.SignCodes) dto.SignSvgs[code] = signSvg(code);
        return JsonSerializer.Serialize(dto, SimJsonContext.Default.WorldDto);
    }

    private static double[] NodeRow(Node n) => new double[]
    {
        n.Id, n.Pos.X, n.Pos.Y, (int)n.Control, n.MajorHorizontal ? 1 : 0, n.Degree, Math.Round(n.Z, 2), n.Box, n.Roundabout ? 1 : 0,
        (int)n.Zone, n.I, n.J, n.Bend ? 1 : 0, Math.Round(n.BendCenter.X, 2), Math.Round(n.BendCenter.Y, 2), n.Used ? 1 : 0, (int)n.Settlement
    };

    private double[] EdgeRow(Edge e)
    {
        var a = City.Nodes[e.A].Pos; var b = City.Nodes[e.B].Pos;
        return new double[]
        {
            e.Id, e.A, e.B, a.X, a.Y, b.X, b.Y, e.OneWay, e.SpeedLimit, e.School ? 1 : 0, e.HasCrosswalk ? e.CrosswalkS : -1, e.Horizontal ? 1 : 0,
            (int)e.Zone, e.Half, e.LaneOffsetFor, e.Lanes, e.Shoulder, e.NoOvertake ? 1 : 0,
            e.HasNarrow ? e.Narrow0 : -1, e.HasNarrow ? e.Narrow1 : -1, e.PriorityFrom, e.Slip ? 1 : 0, e.Median
        };
    }

    /// <summary>A region for the renderer (it asks for the ones around the driver and drops them behind).</summary>
    public string RegionJson(int ri, int rj)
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
        const int W = City.RS + 2;
        var cells = new int[W * W];
        var urban = new int[W * W];
        for (int cj = 0; cj < W; cj++)
            for (int ci = 0; ci < W; ci++)
            {
                int bi = i0 - 1 + ci, bj = j0 - 1 + cj;
                cells[cj * W + ci] = (int)City.CellZone(bi, bj);
                urban[cj * W + ci] = City.IsUrban(bi, bj) && City.IsUrban(bi + 1, bj + 1) && City.IsUrban(bi + 1, bj) && City.IsUrban(bi, bj + 1)
                    ? (int)City.UrbanAt(bi, bj) : 0;
            }
        var dto = new RegionDto
        {
            Ri = ri, Rj = rj, Nodes = nodes.ToArray(), Edges = edges.ToArray(), Cells = cells, Urban = urban,
            Name = City.RegionSettlement(ri, rj) != Settlement.None ? City.SettlementName(i0, j0) : "",
            Buildings = rc.Buildings.Select(b => new double[] { Math.Round(b.X, 2), Math.Round(b.Y, 2), Math.Round(b.W, 2), Math.Round(b.H, 2), b.Color, b.Kind, b.Floors }).ToArray(),
            Signs = rc.Signs.Select(s => new SignDto { X = Math.Round(s.X, 2), Y = Math.Round(s.Y, 2), C = s.Code, R = Math.Round(s.Rot, 4), N = s.Node }).ToArray(),
            Parked = rc.Parked.Select(p => new double[] { Math.Round(p.X, 2), Math.Round(p.Y, 2), Math.Round(p.Angle, 3), p.Color }).ToArray(),
            Lots = rc.Lots.Select(l => new double[] { l.Origin.X, l.Origin.Y, l.U.X, l.U.Y, l.V.X, l.V.Y, Math.Round(l.LU, 2), Math.Round(l.LV, 2), Math.Round(l.GateU, 2), l.Sidewalk }
                .Concat(l.Bays.SelectMany(b => new[] { Math.Round(b.X, 2), Math.Round(b.Y, 2), Math.Round(b.Angle, 4) })).ToArray()).ToArray()
        };
        return JsonSerializer.Serialize(dto, SimJsonContext.Default.RegionDto);
    }

    private readonly List<double> _buf = new(512);

    /// <summary>1 ABS, 2 stability control, 4 retarder, 8 stalled, 16 fallen, 32 aquaplaning, 64 low air, 128 hot brakes, 256 gear refused, 512 has ABS/air gauges.</summary>
    private int MachineFlags()
    {
        var p = Player;
        return (Time - p.AbsAt < 0.4 ? 1 : 0) | (Time - p.EscAt < 0.4 ? 2 : 0) | (p.Retarder ? 4 : 0) | (p.Stalled ? 8 : 0) | (p.Fallen ? 16 : 0)
            | (p.Aquaplaning ? 32 : 0) | (p.Profile.AirBrakes && p.Air < 5 ? 64 : 0) | (p.BrakeFade > 0.05 ? 128 : 0) | (Time - p.GrindAt < 0.4 ? 256 : 0)
            | (p.Profile.AirBrakes ? 512 : 0);
    }

    public string FrameJson()
    {
        var f = new FrameDto
        {
            T = Time,
            P = new[] { Player.Pos.X, Player.Pos.Y, Player.Angle, Player.Speed, Player.Signal, Player.Braking ? 1 : 0, Player.Belt ? 1 : 0, Math.Round(Player.Steer, 3),
                        Math.Round(City.HeightAt(Player.Pos), 3), Math.Round(Math.Atan(City.GradeAt(Player.Pos, Player.Heading)), 4), (int)CurrentZone,
                        Math.Round(Player.LongAcc, 2), Math.Round(Player.LatAcc, 2), Math.Round(Player.Rpm), Player.Gear, Math.Round(Player.Slip, 2),
                        Math.Round(Player.Throttle, 2), Math.Round(Player.V, 2), Player.Lights ? 1 : 0, Math.Round(Player.Damage.Total, 2), Player.Disabled ? 1 : 0,
                        // 21.. lean, water and sand under the wheels, warning lights, air pressure, brake heat, red line, clutch
                        Math.Round(Player.Lean, 3), Math.Round(Player.Water, 2), Math.Round(Player.Sand, 2), MachineFlags(),
                        Math.Round(Player.Air, 1), Math.Round(Player.BrakeTemp), Player.Profile.RedlineRpm, Math.Round(Player.ClutchPedal, 2) }
        };

        _buf.Clear();
        foreach (var v in Vehicles)
        {
            int flags = (v.Siren ? 1 : 0) | (v.Hazard ? 2 : 0) | (v.Braking ? 4 : 0) | (v.Signal < 0 ? 8 : 0) | (v.Signal > 0 ? 16 : 0) | (v.Lights ? 32 : 0);
            _buf.Add(Math.Round(v.Pos.X, 2)); _buf.Add(Math.Round(v.Pos.Y, 2)); _buf.Add(Math.Round(v.Heading.Angle, 3));
            _buf.Add((int)v.Kind); _buf.Add(v.Color); _buf.Add(v.Length); _buf.Add(v.Width); _buf.Add(flags);
            _buf.Add(v.Id); _buf.Add(Math.Round(v.Speed, 2));
            _buf.Add(Math.Round(City.HeightAt(v.Pos), 2)); _buf.Add(Math.Round(Math.Atan(City.GradeAt(v.Pos, v.Heading)), 3));
            _buf.Add(Math.Round(v.Acc, 2)); _buf.Add(Math.Round(v.LatAccel, 2));
            _buf.Add((int)v.Model);
        }
        f.V = _buf.ToArray();

        _buf.Clear();
        foreach (var p in Pedestrians)
        {
            _buf.Add(Math.Round(p.Pos.X, 2)); _buf.Add(Math.Round(p.Pos.Y, 2)); _buf.Add(p.Color); _buf.Add(p.Child ? 1 : 0);
            _buf.Add(Math.Round(p.Heading.Angle, 3)); _buf.Add(p.State is PedState.Crossing or PedState.Walking ? 1 : 0);
            _buf.Add(p.Id); _buf.Add(p.Outfit); _buf.Add(Math.Round(p.Pace, 2));
            _buf.Add(Math.Round(City.HeightAt(p.Pos), 2));
        }
        f.Ped = _buf.ToArray();

        _buf.Clear();
        var h = new Vec2(1, 0); var vdir = new Vec2(0, 1);
        foreach (var n in City.LoadedNodes)
        {
            if (n.Control != NodeControl.Light || n.Degree < 3 || n.Roundabout) continue;
            if (Math.Abs(n.Pos.X - Player.Pos.X) > 450 || Math.Abs(n.Pos.Y - Player.Pos.Y) > 450) continue;
            _buf.Add(n.Id); _buf.Add((int)City.LightFor(n, h, Time)); _buf.Add((int)City.LightFor(n, vdir, Time));
        }
        f.L = _buf.ToArray();

        _buf.Clear();
        _buf.Add(Player.Pos.X); _buf.Add(Player.Pos.Y);
        foreach (var r in Route) { var rp = City.Nodes[r].Pos; _buf.Add(rp.X); _buf.Add(rp.Y); }
        if (!OnCircuit) { _buf.Add(DestPoint.X); _buf.Add(DestPoint.Y); }
        f.R = _buf.ToArray();
        f.D = OnCircuit ? [] : new[] { DestPoint.X, DestPoint.Y };   // a lap has no destination to mark
        if (Situation != null) { f.Fz = TimeStandsStill ? 1 : 0; f.Mk = MarkFrame(); f.Rw = Rail?.Frame() ?? []; }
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

        return JsonSerializer.Serialize(f, SimJsonContext.Default.FrameDto);
    }
}
