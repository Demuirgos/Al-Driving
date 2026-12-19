namespace ElDriving.Sim;

public enum NodeControl { Uncontrolled, Stop, Yield, Light }

/// <summary>What a driver arriving at a node from a given direction has to do.</summary>
public enum ApproachControl { Free, PriorityRight, Stop, Yield, Major, Light }

public enum LightColor { Green, Amber, Red }

/// <summary>Lot: a car park and its driveway (drivable, off the street network).</summary>
public enum Surface { Road, Sidewalk, Building, Lot }

/// <summary>The kind of road / landscape: town (agglomération), countryside, mountain or motorway.</summary>
public enum Zone { City = 0, Rural = 1, Mountain = 2, Motorway = 3 }

/// <summary>Size of a settlement: from a hamlet to a big city like Casablanca.</summary>
public enum Settlement { None = 0, Village = 1, Town = 2, Medium = 3, Big = 4 }

/// <summary>What a part of a settlement is: it sets how busy its streets are at each hour.</summary>
public enum District { Outside, Centre, Souk, Residential, Industrial, Outskirts }

public sealed class Node
{
    public int Id;
    public int I, J;
    public Vec2 Pos;
    public NodeControl Control;
    public bool MajorHorizontal;
    public double LightOffset;
    public double Z;                 // elevation of the ground, metres
    /// <summary>Height of the road that runs along x here, and of the one along y: they differ where one passes over the other.</summary>
    public double ZH, ZV;
    /// <summary>The two roads cross at different heights, and have nothing to do with each other.</summary>
    public bool Crossing;
    /// <summary>Under the ground, in the middle of a tunnel.</summary>
    public bool Buried;
    public double ZOn(bool horizontal) => horizontal ? ZH : ZV;
    public double Box = City.BoxHalf; // half size of the junction box
    public bool Roundabout;
    /// <summary>A curve where a country or mountain road turns: the carriageway follows an arc of radius Box round BendCenter.</summary>
    public bool Bend;
    public Vec2 BendCenter;
    /// <summary>Radius of the curve (a grown town's curves are of any size and angle).</summary>
    public double BendRadius = City.BendRadius;
    public double BendHalf;
    /// <summary>A junction of a grown town (or a gate into one): its roads come in at any angle.</summary>
    public bool Org;
    /// <summary>The neighbours along the road through (the main road) at a junction of a grown town; null on the grid.</summary>
    public List<int>? Main;
    /// <summary>Each road's far node and the direction it leaves in (grown towns).</summary>
    public List<(int to, Vec2 u)> Arms = new();
    /// <summary>The paved area of a grown town's junction, counter-clockwise.</summary>
    public Vec2[]? Hull;
    public Zone Zone;
    public Settlement Settlement;    // the settlement this (urban) node belongs to
    public readonly List<int> Edges = new();
    /// <summary>The roads that meet here. At a <see cref="Crossing"/> nobody meets anybody: the road just goes on.</summary>
    public int Degree => Crossing ? 2 : Edges.Count;
    public bool Used => Edges.Count > 0;
}

public sealed class Edge
{
    public int Id;
    public int A, B;            // A is always left/top of B
    public Vec2 Dir;            // unit A -> B
    public double Length;
    public bool Horizontal;
    /// <summary>0 = two-way, +1 = only A->B allowed, -1 = only B->A allowed.</summary>
    public int OneWay;
    public int SpeedLimit = 60;
    public bool School;
    public double CrosswalkS = double.NaN; // distance from A along the edge, NaN if none
    public string Name = "";
    public Zone Zone;
    public double Half = City.RoadHalf;        // carriageway half width
    public double LaneOff = City.LaneOffset;   // centre of the right-hand (outer) lane from the centreline
    public int Lanes = 1;                      // lanes per direction
    public double Shoulder = City.Sidewalk;    // pavement (town) or verge width beside the carriageway
    public double Median;                      // half width of a raised central reservation (boulevards, motorway)
    public bool NoOvertake;                    // continuous centre line
    public double Narrow0 = double.NaN, Narrow1 = double.NaN; // single-lane section, distances from A
    public int PriorityFrom = -1;              // travellers leaving this node have priority in the narrow section
    public bool Works;                         // the single-lane section is road works: one lane shut behind cones
    public bool Flagman;                       // ...and a flagman with a STOP / GO paddle controls it (not the signs)
    public double NarrowLat;                   // where the open lane of the section runs, from the centreline (right of A->B)
    public bool Slip;                          // motorway access road
    public Structure Structure;                // what carries it: the ground, a bridge, a viaduct, or it is in a tunnel
    /// <summary>The urban expressway.</summary>
    public bool Express => Structure == Structure.Viaduct;
    public bool Tunnel => Structure is Structure.TunnelA or Structure.TunnelB;
    /// <summary>A street with pavements, where people walk, park and stop.</summary>
    public bool Street => Zone == Zone.City && !Slip && !Express && !Tunnel;
    public bool HasCrosswalk => !double.IsNaN(CrosswalkS);
    public bool HasNarrow => !double.IsNaN(Narrow0);
    public double LaneOffsetFor => OneWay != 0 ? 0 : LaneOff;
    /// <summary>The outer lane of this boulevard is a bus lane (art. 88): general traffic keeps to the inner one.</summary>
    public bool BusLane;
    /// <summary>A painted cycle lane runs along the right-hand kerb of this one-way street.</summary>
    public bool CycleLane;
    /// <summary>The cycle lane's inner edge, from the centreline (the right-hand side of the direction of travel).</summary>
    public const double CycleLaneEdge = 2.0;
    /// <summary>Where general traffic drives, from the centreline.</summary>
    public double DriveOff => BusLane ? LaneOff - City.LaneWidth : LaneOffsetFor;
    /// <summary>A speed bump (dos-d'âne) across the road, its middle this far from A; NaN if none (City.Roadside.cs).</summary>
    public double BumpS = double.NaN;
    /// <summary>A fixed speed camera beside the road this far from A, watching the traffic that comes from node CameraFrom; NaN if none.</summary>
    public double CameraS = double.NaN;
    public int CameraFrom = -1;
    /// <summary>A motorway toll plaza (barrière de péage), its booth line this far from A; NaN if none.</summary>
    public double TollS = double.NaN;
    /// <summary>A motorway block next to a toll plaza, where the limit steps down to the booths.</summary>
    public bool NearToll;
    public bool HasBump => !double.IsNaN(BumpS);
    public bool HasCamera => !double.IsNaN(CameraS);
    public bool Toll => !double.IsNaN(TollS);
    public double HalfAt(double s) => Toll ? City.TollHalfAt(this, s) : HasNarrow && s >= Narrow0 && s <= Narrow1 ? City.NarrowHalf : Half;
    /// <summary>The middle of the road at s: off-centre past road works.</summary>
    public double LatAt(double s) => HasNarrow && s >= Narrow0 && s <= Narrow1 ? NarrowLat : 0;
    /// <summary>A town boulevard with two lanes each way and a planted median.</summary>
    public bool Boulevard => Lanes >= 2 && Street;
    /// <summary>Lateral offset (from the centreline) of parked cars' centres: half on the kerb.</summary>
    public double ParkLat => Half + 0.6;

    public bool Allows(int fromNode) => OneWay == 0 || (OneWay == 1 ? fromNode == A : fromNode == B);
    public int Other(int n) => n == A ? B : A;
}

public struct Location
{
    public Surface Surface;
    public int NodeId;
    public int EdgeId;
    public double S;     // along edge A->B
    public double Lat;   // signed lateral distance from centerline (positive = right of A->B)
    public bool Median;  // on a central reservation
    public bool Works;   // in the lane shut for road works (cones, barriers)
    public bool Toll;    // on an island of a toll plaza (a booth)
}

public sealed record SignPlacement(double X, double Y, string Code, double Rot, int Node = -1);
/// <summary>Kind: 0 town building, 1 park, 2 farmhouse, 3 village house.</summary>
public sealed record Building(double X, double Y, double W, double H, int Color, int Kind, int Floors = 2, double Angle = 0);
/// <summary>A car parked half on the pavement, as is common in Moroccan streets. Solid for the player.</summary>
public sealed record ParkedCar(double X, double Y, double Angle, int Color, int Edge, int Side)
{
    public const double Length = 4.2, Width = 1.75;
    public Vec2 Pos => new(X, Y);
}

/// <summary>The heavy content of one region: what stands along its roads.</summary>
public sealed class RegionContent
{
    public int RI, RJ;
    public readonly List<int> Nodes = new();     // used nodes owned by the region
    public readonly List<int> Edges = new();     // edges whose A node is in the region
    public readonly List<Building> Buildings = new();
    public readonly List<SignPlacement> Signs = new();
    public readonly List<ParkedCar> Parked = new();
    public readonly List<ParkingLot> Lots = new();
    /// <summary>The parks of a grown town, as outlines.</summary>
    public readonly List<Vec2[]> Parks = new();
}

/// <summary>
/// An endless, deterministic world on a grid of 72 m blocks, cut into regions of 8 x 8 blocks.
/// Every road, junction and height is a pure function of the seed and the grid position, so any part of
/// the world can be (re)built on demand: nodes and edges are materialised lazily, and the heavy content
/// (buildings, signs, parked cars) is generated per region as the driver approaches and dropped behind.
///
/// Layout: regions are grouped 3 x 3 into "super-cells", each holding at most one settlement — a big city
/// with boulevards (like Casablanca), a medium city, a town or a village. A regional road network every
/// 8 blocks links everything; between settlements it is countryside or mountain (winding, single-lane
/// sections, villages), and on some rows a motorway runs from city to city.
/// </summary>
public sealed partial class City
{
    public const double Block = 72;
    public const double RoadHalf = 3.5;
    public const double LaneOffset = 1.75;
    public const double Sidewalk = 3.0;
    public const double BoxHalf = 3.5;
    public const double CrosswalkHalf = 1.6;
    public const double LightCycle = 27;
    public const double NarrowHalf = 1.9;
    // A standard roundabout is 26 m across, like a real single-lane one: a broad 8.5 m ring (room for a lorry
    // to swing round) about a 9 m island. Cars keep to the middle of the ring.
    public const double RingIn = 4.5, RingOut = 13.0, RingLane = 9.0;
    /// <summary>Outer radius of a large roundabout (out in the country, and where a motorway's slip road comes off):
    /// 44 m across, the same broad ring about a bigger island.</summary>
    public const double BigRingOut = 22.0;
    // A roundabout's size is its box: the ring is always one wide lane, its island fills the rest.
    public static double RingOutOf(Node n) => n.Box;
    public static double RingInOf(Node n) => n.Box - (RingOut - RingIn);
    public static double RingLaneOf(Node n) => n.Box - (RingOut - RingLane);
    public const double MotorwayHalf = 9.0, MotorwayLaneOff = 5.85, LaneWidth = 3.5;
    public const double BoulevardHalf = 8.6, BoulevardLaneOff = 6.65, BoulevardMedian = 1.4;
    public const double BendRadius = 11;
    /// <summary>How far the gravel at a country junction reaches past the box (a 45° chamfer).</summary>
    public const double CornerCut = 6;
    public const int RS = 8;          // region size in blocks
    public const int SC = 3;          // super-cell size in regions
    private const int Off = 8192;     // grid coordinates are kept within ±8191 (±590 km): ids from 2^30 up are those of grown towns

    public int Seed { get; }
    public NodeTable Nodes { get; }
    public EdgeTable Edges { get; }

    public City(int seed)
    {
        Seed = seed;
        Nodes = new NodeTable(this);
        Edges = new EdgeTable(this);
    }

    // ================================================================ ids and grid helpers

    public static int NodeId(int i, int j) => ((j + Off) << 15) | (i + Off);
    public static (int i, int j) NodeIJ(int id) => ((id & 0x7FFF) - Off, (id >> 15) - Off);
    public static int EdgeIdOf(int i, int j, int dir) => NodeId(i, j) * 2 + dir;
    public static int FloorDiv(int a, int b) => a >= 0 ? a / b : -((-a + b - 1) / b);
    public static int Mod(int a, int b) => ((a % b) + b) % b;
    public static (int ri, int rj) RegionOfNode(int i, int j) => (FloorDiv(i, RS), FloorDiv(j, RS));
    public static (int ri, int rj) RegionAt(Vec2 p)
        => (FloorDiv((int)Math.Floor(p.X / Block), RS), FloorDiv((int)Math.Floor(p.Y / Block), RS));
    public static Vec2 NodePos(int i, int j) => new(i * Block, j * Block);

    public Node NodeAt(int i, int j) => GetNode(NodeId(i, j));

    public Edge? EdgeBetween(int a, int b)
    {
        foreach (var e in Nodes[a].Edges)
            if (Edges[e].Other(a) == b) return Edges[e];
        return null;
    }

    // ================================================================ hashing and noise

    private uint H(int a, int b, int c = 0, int d = 0)
    {
        unchecked
        {
            uint h = (uint)Seed * 0x9E3779B1u + 0x7F4A7C15u;
            h ^= (uint)a * 0x85EBCA77u; h = (h << 13) | (h >> 19); h *= 0xC2B2AE3Du;
            h ^= (uint)b * 0x27D4EB2Fu; h = (h << 11) | (h >> 21); h *= 0x165667B1u;
            h ^= (uint)c * 0x9E3779B9u; h = (h << 7) | (h >> 25); h *= 0x85EBCA6Bu;
            h ^= (uint)d * 0xC2B2AE35u;
            h ^= h >> 16; h *= 0x7FEB352Du; h ^= h >> 15; h *= 0x846CA68Bu; h ^= h >> 16;
            return h;
        }
    }
    /// <summary>Deterministic value in [0, 1).</summary>
    private double R(int a, int b, int c = 0, int d = 0) => H(a, b, c, d) / 4294967296.0;

    /// <summary>Smooth value noise in [-1, 1].</summary>
    private double Noise(double x, double y, int salt)
    {
        int xi = (int)Math.Floor(x), yi = (int)Math.Floor(y);
        double xf = x - xi, yf = y - yi;
        double u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
        double a = R(xi, yi, salt, 11), b = R(xi + 1, yi, salt, 11), c = R(xi, yi + 1, salt, 11), d = R(xi + 1, yi + 1, salt, 11);
        return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
    }

    // ================================================================ macro plan: settlements, mountains, motorways

    private readonly record struct SettlementPlan(Settlement Kind, int R0i, int R0j, int R1i, int R1j);
    private readonly Dictionary<long, SettlementPlan> _settlements = new();

    private static long Key(int a, int b) => ((long)a << 32) ^ (uint)b;

    /// <summary>The settlement of super-cell (si, sj) and the regions it covers.</summary>
    private SettlementPlan SettlementOf(int si, int sj)
    {
        long k = Key(si, sj);
        if (_settlements.TryGetValue(k, out var s)) return s;
        int r0i = si * SC, r0j = sj * SC;
        // The heart of every world: a big city, a motorway east to a medium city, a mountain massif to the
        // south-east with a village at the pass, a market town to the south.
        if (si == 0 && sj == 0) s = new(Settlement.Big, 0, 0, 2, 2);
        else if (si == 1 && sj == 0) s = new(Settlement.Medium, 4, 0, 5, 1);
        else if (si == 1 && sj == 1) s = new(Settlement.Village, 4, 4, 4, 4);
        else if (si == 0 && sj == 1) s = new(Settlement.Town, 1, 4, 1, 4);
        else
        {
            double r = R(si, sj, 1, 1);
            int ai = (int)(H(si, sj, 2, 1) % 2), aj = (int)(H(si, sj, 3, 1) % 2);
            int ti = (int)(H(si, sj, 4, 1) % 3), tj = (int)(H(si, sj, 5, 1) % 3);
            // Big cities never touch: only on even super-cells (any two neighbours differ in parity).
            if (Mod(si, 2) == 0 && Mod(sj, 2) == 0 && r < 0.3) s = new(Settlement.Big, r0i, r0j, r0i + 2, r0j + 2);
            // Now and then a town that grows becomes a whole city (on the same squares as the big ones, so they never touch).
            else if (EvenBig(si, sj) || OddBig(si, sj)) s = new(Settlement.Big, r0i, r0j, r0i + 2, r0j + 2);
            else if (r < 0.42) s = new(Settlement.Medium, r0i + ai, r0j + aj, r0i + ai + 1, r0j + aj + 1);
            // A town that grows (City.Organic) spreads over the room of a medium city.
            else if (r < 0.72) s = GrowsAt(si, sj) ? new(Settlement.Medium, r0i + ai, r0j + aj, r0i + ai + 1, r0j + aj + 1)
                                                   : new(Settlement.Town, r0i + ti, r0j + tj, r0i + ti, r0j + tj);
            else if (r < 0.93) s = new(Settlement.Village, r0i + ti, r0j + tj, r0i + ti, r0j + tj);
            else s = new(Settlement.None, 0, 0, -1, -1);
        }
        _settlements[k] = s;
        return s;
    }

    private SettlementPlan SettlementForRegion(int ri, int rj) => SettlementOf(FloorDiv(ri, SC), FloorDiv(rj, SC));

    /// <summary>Settlement class of the region (None if the region is outside its super-cell's settlement).</summary>
    public Settlement RegionSettlement(int ri, int rj)
    {
        if (Course != null) return Course.Urban && ri == 0 && rj == 0 ? Settlement.Town : Settlement.None;
        var s = SettlementForRegion(ri, rj);
        return ri >= s.R0i && ri <= s.R1i && rj >= s.R0j && rj <= s.R1j ? s.Kind : Settlement.None;
    }

    /// <summary>Urban footprint of a settlement, in node coordinates (inclusive).</summary>
    private static (int i0, int j0, int i1, int j1) Footprint(SettlementPlan s)
        => s.Kind == Settlement.Village
            ? (s.R0i * RS + 3, s.R0j * RS + 3, s.R0i * RS + 5, s.R0j * RS + 5)
            : (s.R0i * RS + 1, s.R0j * RS + 1, (s.R1i + 1) * RS - 1, (s.R1j + 1) * RS - 1);

    public Settlement UrbanAt(int i, int j)
    {
        if (Course != null) return CourseUrbanAt(i, j);
        var s = SettlementForRegion(FloorDiv(i, RS), FloorDiv(j, RS));
        if (s.Kind == Settlement.None) return Settlement.None;
        var (i0, j0, i1, j1) = Footprint(s);
        if (i < i0 || i > i1 || j < j0 || j > j1) return Settlement.None;
        return Grown(FloorDiv(FloorDiv(i, RS), SC), FloorDiv(FloorDiv(j, RS), SC)) || !CutOff(s, i, j, i0, j0, i1, j1) ? s.Kind : Settlement.None;
    }
    public bool IsUrban(int i, int j) => UrbanAt(i, j) != Settlement.None;

    /// <summary>Centre (node coordinates) of the settlement that owns node (i, j), if any.</summary>
    public (double ci, double cj) SettlementCentre(int i, int j)
    {
        if (Course != null) return ((Course.I0 + Course.I1) / 2.0, (Course.J0 + Course.J1) / 2.0);
        var s = SettlementForRegion(FloorDiv(i, RS), FloorDiv(j, RS));
        var (i0, j0, i1, j1) = Footprint(s);
        return ((i0 + i1) / 2.0, (j0 + j1) / 2.0);
    }

    /// <summary>
    /// The district of node (i, j): the centre of a settlement (offices, shops, cafés), its souk or medina (packed with
    /// people, slow cars), residential quarters, an industrial zone on one side of the bigger towns, and the outskirts.
    /// </summary>
    public District DistrictAt(int i, int j)
    {
        if (Course != null) return IsUrban(i, j) ? District.Residential : District.Outside;
        var s = SettlementForRegion(FloorDiv(i, RS), FloorDiv(j, RS));
        if (s.Kind == Settlement.None) return District.Outside;
        var (i0, j0, i1, j1) = Footprint(s);
        if (!IsUrban(i, j)) return District.Outside;
        if (InGrownSquare(i, j) && OrganicAt(i, j) is { } grown) return GrownDistrict(grown, NodePos(i, j) + new Vec2(Block / 2, Block / 2));
        double ci = (i0 + i1) / 2.0, cj = (j0 + j1) / 2.0, ri = Math.Max(1, (i1 - i0) / 2.0), rj = Math.Max(1, (j1 - j0) / 2.0);
        double di = (i - ci) / ri, dj = (j - cj) / rj, d = Math.Max(Math.Abs(di), Math.Abs(dj));
        int si = FloorDiv(FloorDiv(i, RS), SC), sj = FloorDiv(FloorDiv(j, RS), SC);
        uint h = H(si, sj, 41, 3);
        // The souk sits just off the centre, on a side chosen per settlement.
        double sa = (h % 8) * Math.PI / 4;
        double sukI = ci + Math.Cos(sa) * ri * 0.3, sukJ = cj + Math.Sin(sa) * rj * 0.3;
        double sukR = s.Kind switch { Settlement.Big => 2.2, Settlement.Medium => 1.6, _ => 1.0 };
        bool souk = Math.Abs(i - sukI) <= sukR && Math.Abs(j - sukJ) <= sukR;
        switch (s.Kind)
        {
            case Settlement.Village:
                return d <= 0.5 ? District.Centre : District.Residential;
            case Settlement.Town:
                if (souk && d < 0.6) return District.Souk;
                return d <= 0.3 ? District.Centre : d > 0.85 ? District.Outskirts : District.Residential;
            default:
                if (souk) return District.Souk;
                if (d <= (s.Kind == Settlement.Big ? 0.24 : 0.3)) return District.Centre;
                // The industrial zone fills one quarter of the edge, on the side of the settlement away from the souk.
                double ia = sa + Math.PI;
                if (d > 0.7 && di * Math.Cos(ia) + dj * Math.Sin(ia) > 0.72) return District.Industrial;
                return d > 0.85 ? District.Outskirts : District.Residential;
        }
    }

    /// <summary>Day of the week (0 Monday … 5 Saturday) of the weekly souk of the settlement owning node (i, j).</summary>
    public int MarketDay(int i, int j)
    {
        int si = FloorDiv(FloorDiv(i, RS), SC), sj = FloorDiv(FloorDiv(j, RS), SC);
        return (int)(H(si, sj, 43, 1) % 6);
    }

    /// <summary>Settlement class of the settlement owning node (i, j) (even outside its footprint).</summary>
    public Settlement SettlementKindNear(int i, int j) => SettlementForRegion(FloorDiv(i, RS), FloorDiv(j, RS)).Kind;

    private static readonly string[] Prefix = { "Sidi ", "Aït ", "Dar ", "Ouled ", "Bni ", "Aïn ", "Ras ", "Tizi ", "", "", "Souk " };
    private static readonly string[] Root = { "Nour", "Zahra", "Lmaâden", "Taddart", "Hammou", "Boulaouane", "Tafilalt", "Lghorba", "Rami", "Tamesna",
        "Bouzid", "Ifran", "Larbi", "Ouarzaz", "Massira", "Amelal", "Tiddas", "Lkhir", "Assafi", "Mansour", "Tighza", "Bahja" };

    /// <summary>A made-up name for the settlement of super-cell (si, sj).</summary>
    public string SettlementName(int i, int j)
    {
        if (Course != null) return "Practice area";
        int si = FloorDiv(FloorDiv(i, RS), SC), sj = FloorDiv(FloorDiv(j, RS), SC);
        if (si == 0 && sj == 0) return "Dar Lbida";
        return Prefix[H(si, sj, 7, 7) % Prefix.Length] + Root[H(si, sj, 8, 7) % Root.Length];
    }

    /// <summary>Mountain massif? Big and medium cities are always on the plain.</summary>
    public bool RegionMountain(int ri, int rj)
    {
        if (Course != null) return Course.Kind == CourseKind.Mountain;
        int si = FloorDiv(ri, SC), sj = FloorDiv(rj, SC);
        if (si == 1 && sj == 1) return true;
        if ((si == 0 || si == 1) && sj == 0) return false;
        var k = RegionSettlement(ri, rj);
        if (k is Settlement.Big or Settlement.Medium) return false;
        if (RiverColumn(si) is var river && river != int.MinValue && FloorDiv(river, RS) == ri) return false;   // a river keeps to its valley
        return Noise(ri / 3.3 + 17.1, rj / 3.3 - 4.2, 3) > 0.22;
    }

    /// <summary>Region rows (the middle one of a super-cell row) where a motorway runs between the towns.</summary>
    public bool MotorwayRow(int rj)
    {
        if (Mod(rj, SC) != 1) return false;
        int sj = FloorDiv(rj, SC);
        if (sj == 0) return true;
        if (sj == 1) return false;
        return R(sj, 0, 9, 9) < 0.55;
    }

    private bool MotorwayHere(int ri, int rj) => MotorwayRow(rj) && !IsUrban(ri * RS + 4, rj * RS + 4);

    // ================================================================ per-node and per-edge classification

    public Zone NodeZone(int i, int j)
    {
        if (Course != null) return CourseZone(i, j);
        if (IsUrban(i, j)) return Zone.City;
        int rj = FloorDiv(j, RS);
        if (Mod(j, RS) == 4 && MotorwayRow(rj)) return Zone.Motorway;
        return RegionMountain(FloorDiv(i, RS), rj) ? Zone.Mountain : Zone.Rural;
    }

    /// <summary>Landscape of the block whose top-left node is (i, j).</summary>
    public Zone CellZone(int i, int j)
    {
        if (Course != null) return CourseCellZone(i, j);
        if (GrownCell(i, j) is { } grown) return grown;
        if (IsUrban(i, j) && IsUrban(i + 1, j + 1) && IsUrban(i + 1, j) && IsUrban(i, j + 1)) return Zone.City;
        return RegionMountain(FloorDiv(i, RS), FloorDiv(j, RS)) ? Zone.Mountain
             : MotorwayRow(FloorDiv(j, RS)) && Mod(j, RS) is 3 or 4 ? Zone.Motorway : Zone.Rural;
    }

    public Zone ZoneAt(Vec2 p) => CellZone((int)Math.Floor(p.X / Block), (int)Math.Floor(p.Y / Block));

    public enum Cat { None, Motorway, Slip, Boulevard, TownMain, Street, RuralMain, RuralEntry, Mountain, Farm, Express }

    private bool Winding(int ri, int rj)
        => RegionMountain(ri, rj) && !MotorwayHere(ri, rj) && RegionSettlement(ri, rj) is Settlement.None or Settlement.Village;

    private bool InWinding(int ri, int rj, int lx, int ly, int dir)
    {
        bool flip = (H(ri, rj, 21, 3) & 1) == 1;
        int r2 = flip ? 6 : 2, r6 = flip ? 2 : 6;
        if (dir == 0)
            return (ly == 4 && lx is 0 or 3 or 4 or 7) || (ly == r2 && lx is 1 or 2) || (ly == r6 && lx is 5 or 6);
        bool Leg(int col, int a, int b) => lx == col && ly >= Math.Min(a, b) && ly < Math.Max(a, b);
        return Leg(1, r2, 4) || Leg(3, r2, 4) || Leg(5, 4, r6) || Leg(7, 4, r6);
    }

    private bool LoopQuadrant(int ri, int rj, int q)
    {
        if (RegionMountain(ri, rj) || RegionSettlement(ri, rj) != Settlement.None || MotorwayHere(ri, rj)) return false;
        return R(ri, rj, 30 + q, 5) <= 0.45;
    }

    private bool InLoop(int ri, int rj, int lx, int ly, int dir)
    {
        // Farm-road loops hooked onto the regional roads: NE, NW, SE, SW.
        for (int q = 0; q < 4; q++)
        {
            int row = q < 2 ? 1 : 7, col = q % 2 == 0 ? 7 : 1;
            bool east = q % 2 == 0;
            bool hit = dir == 0
                ? ly == row && (east ? lx >= 4 && lx <= 6 : lx >= 1 && lx <= 3)
                : lx == col && (q < 2 ? ly >= 1 && ly <= 3 : ly >= 4 && ly <= 6);
            if (hit && LoopQuadrant(ri, rj, q)) return true;
        }
        return false;
    }

    private bool IsBoundary(int i, int j)
        => !IsUrban(i - 1, j) || !IsUrban(i + 1, j) || !IsUrban(i, j - 1) || !IsUrban(i, j + 1);

    private readonly Dictionary<int, Cat> _cat = new();

    public Cat EdgeCat(int i, int j, int dir)
    {
        int id = EdgeIdOf(i, j, dir);
        if (_cat.TryGetValue(id, out var c)) return c;
        c = ComputeCat(i, j, dir);
        if (_cat.Count > 200_000) _cat.Clear();
        _cat[id] = c;
        return c;
    }

    private Cat ComputeCat(int i, int j, int dir)
    {
        if (Course != null) return Course.Roads.GetValueOrDefault((i, j, dir), Cat.None);
        int bi = i + (dir == 0 ? 1 : 0), bj = j + (dir == 1 ? 1 : 0);
        if (InGrownSquare(i, j) && InGrownSquare(bi, bj)) return Cat.None;   // a grown town has roads of its own
        var ua = UrbanAt(i, j); var ub = UrbanAt(bi, bj);
        var za = NodeZone(i, j); var zb = NodeZone(bi, bj);
        bool hLine = dir == 0 && Mod(j, RS) == 4, vLine = dir == 1 && Mod(i, RS) == 4;
        var (ri, rj) = RegionOfNode(i, j);
        int lx = Mod(i, RS), ly = Mod(j, RS);

        if (hLine && (za == Zone.Motorway || zb == Zone.Motorway))
            return za == Zone.Motorway && zb == Zone.Motorway ? Cat.Motorway : Cat.Slip;

        if (Winding(ri, rj))
        {
            if (InWinding(ri, rj, lx, ly, dir))
                return ua != Settlement.None && ub != Settlement.None ? Cat.TownMain : Cat.Mountain;
            if (hLine) hLine = false;   // the straight line is replaced by the switchbacks
        }

        if (hLine || vLine)
        {
            bool bothUrban = ua != Settlement.None && ub != Settlement.None;
            if (bothUrban) return ua >= Settlement.Medium ? Cat.Boulevard : Cat.TownMain;
            if (za == Zone.Mountain || zb == Zone.Mountain) return Cat.Mountain;
            if (ua != Settlement.None || ub != Settlement.None) return Cat.RuralEntry;
            return Cat.RuralMain;
        }

        if (ua != Settlement.None && ub != Settlement.None)
            return dir == 0 && OnExpress(i, j) ? Cat.Express : Removed(i, j, dir) ? Cat.None : Cat.Street;

        if (FloorDiv(bi, RS) == ri && FloorDiv(bj, RS) == rj && InLoop(ri, rj, lx, ly, dir))
            return Cat.Farm;
        return Cat.None;
    }

    public bool EdgeExists(int i, int j, int dir) => EdgeCat(i, j, dir) != Cat.None;

    /// <summary>Half width of the carriageway of a road category (used for junction boxes and building insets).</summary>
    public static double HalfOf(Cat c) => c switch
    {
        Cat.Motorway or Cat.Slip => MotorwayHalf,
        Cat.Boulevard or Cat.Express => BoulevardHalf,
        Cat.Mountain or Cat.Farm => 3.0,
        Cat.None => 0,
        _ => RoadHalf
    };

    private int OneWayOf(int i, int j, int dir)
    {
        if (Course != null) return 0;
        // One-way couplets: two parallel streets in opposite directions, so the block between them is a loop
        // and the network stays strongly connected.
        if (dir == 1 && Mod(j, 4) == 2 && Mod(i, 4) is 2 or 3)
        {
            int i0 = Mod(i, 4) == 2 ? i : i - 1;
            if (!Couplet(i0, j, i0 + 1, j + 1, 51)) return 0;
            int s = (H(i0, j, 52, 0) & 1) == 0 ? 1 : -1;
            return i == i0 ? s : -s;
        }
        if (dir == 0 && Mod(i, 4) == 0 && Mod(j, 4) is 2 or 3)
        {
            int j0 = Mod(j, 4) == 2 ? j : j - 1;
            if (!Couplet(i, j0, i + 1, j0 + 1, 53)) return 0;
            int s = (H(i, j0, 54, 0) & 1) == 0 ? 1 : -1;
            return j == j0 ? s : -s;
        }
        return 0;
    }

    private bool Couplet(int i0, int j0, int i1, int j1, int salt)
    {
        if (UrbanAt(i0, j0) < Settlement.Town || UrbanAt(i1, j1) < Settlement.Town || UrbanAt(i0, j1) < Settlement.Town || UrbanAt(i1, j0) < Settlement.Town) return false;
        if (R(i0, j0, salt, 0) >= 0.9) return false;
        // All four sides of the loop must be there, and a way out at every corner (there is no turning back in a one-way street).
        int Arms(int a, int b) => Incident(a, b).Count();
        if (Arms(i0, j0) < 3 || Arms(i1, j0) < 3 || Arms(i0, j1) < 3 || Arms(i1, j1) < 3) return false;
        return EdgeCat(i0, j0, 0) == Cat.Street && EdgeCat(i0, j1, 0) == Cat.Street && EdgeCat(i0, j0, 1) == Cat.Street && EdgeCat(i1, j0, 1) == Cat.Street;
    }

    // ================================================================ heights

    private readonly Dictionary<int, double> _z = new();

    /// <summary>Weight of a landscape around a node, blended between region centres so heights never step.</summary>
    private (double mount, double city, double rural) Weights(int i, int j)
    {
        double fx = (i - 3.5) / RS, fy = (j - 3.5) / RS;
        int ri = (int)Math.Floor(fx), rj = (int)Math.Floor(fy);
        double tx = fx - ri, ty = fy - rj;
        tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
        double m = 0, c = 0, r = 0;
        for (int dy = 0; dy <= 1; dy++)
            for (int dx = 0; dx <= 1; dx++)
            {
                double w = (dx == 0 ? 1 - tx : tx) * (dy == 0 ? 1 - ty : ty);
                bool mount = RegionMountain(ri + dx, rj + dy);
                var set = RegionSettlement(ri + dx, rj + dy);
                if (mount) m += w;
                else if (set >= Settlement.Town) c += w;
                else r += w;
            }
        return (m, c, r);
    }

    /// <summary>Height of node (i, j): gentle plains, cities built on hills, mountain massifs.</summary>
    public double ZAt(int i, int j)
    {
        int id = NodeId(i, j);
        if (_z.TryGetValue(id, out var z)) return z;
        if (Course != null) return _z[id] = CourseZ(i, j);
        z = RawZ(i, j);
        // Along a motorway the hills are cut through and the hollows filled in.
        int rj = FloorDiv(j, RS), off = Math.Abs(Mod(j, RS) - 4);
        if (off < 3 && MotorwayRow(rj))
        {
            double sum = 0;
            for (int k = -3; k <= 3; k++) sum += k == 0 ? z : RawZ(i + k, j);
            z += (sum / 7 - z) * (1 - off / 3.0);
        }
        z = Math.Round(z, 1);
        if (_z.Count > 200_000) _z.Clear();
        _z[id] = z;
        return z;
    }

    private readonly Dictionary<int, double> _raw = new();
    private double RawZ(int i, int j)
    {
        int id = NodeId(i, j);
        if (_raw.TryGetValue(id, out var z)) return z;
        var (m, c, r) = Weights(i, j);
        z = 14 * (0.5 + 0.5 * Noise(i / 38.0, j / 38.0, 61))
          + m * (14 + 46 * (0.5 + 0.5 * Noise(i / 30.0, j / 30.0, 62)))
          + c * (22 + 25 * Noise(i / 11.0, j / 11.0, 63) + 4 * Noise(i / 5.0, j / 5.0, 65))
          + r * (14 + 12 * Noise(i / 12.0, j / 12.0, 64));
        z = TowardsRiver(i, z);
        if (_raw.Count > 200_000) _raw.Clear();
        return _raw[id] = z;
    }

    // ================================================================ materialisation

    private readonly Dictionary<int, Node> _nodes = new();
    private readonly Dictionary<int, Edge> _edges = new();

    public Node GetNode(int id)
    {
        if (id >= OrgNodeBase) return OrgNode(id);
        if (_nodes.TryGetValue(id, out var n)) return n;
        var (i, j) = NodeIJ(id);
        n = BuildNode(i, j);
        _nodes[id] = n;
        return n;
    }

    public Edge GetEdge(int id)
    {
        if (id >= OrgEdgeBase) return OrgEdge(id);
        if (_edges.TryGetValue(id, out var e)) return e;
        int nid = id >> 1, dir = id & 1;
        var (i, j) = NodeIJ(nid);
        e = BuildEdge(i, j, dir) ?? throw new InvalidOperationException($"No road at {i},{j},{dir}");
        _edges[id] = e;
        return e;
    }

    /// <summary>The (up to) four roads at a node: id, category, and whether it leaves horizontally.</summary>
    private IEnumerable<(int id, Cat cat, bool horizontal, int other)> Incident(int i, int j)
    {
        var c = EdgeCat(i, j, 0); if (c != Cat.None) yield return (EdgeIdOf(i, j, 0), c, true, NodeId(i + 1, j));
        c = EdgeCat(i - 1, j, 0); if (c != Cat.None) yield return (EdgeIdOf(i - 1, j, 0), c, true, NodeId(i - 1, j));
        c = EdgeCat(i, j, 1); if (c != Cat.None) yield return (EdgeIdOf(i, j, 1), c, false, NodeId(i, j + 1));
        c = EdgeCat(i, j - 1, 1); if (c != Cat.None) yield return (EdgeIdOf(i, j - 1, 1), c, false, NodeId(i, j - 1));
    }

    private Node BuildNode(int i, int j)
    {
        var n = new Node { Id = NodeId(i, j), I = i, J = j, Pos = NodePos(i, j), Zone = NodeZone(i, j), Z = ZAt(i, j), Settlement = UrbanAt(i, j) };
        n.ZH = n.ZV = n.Z;
        var inc = Incident(i, j).ToList();
        foreach (var x in inc) n.Edges.Add(x.id);
        if (inc.Count == 0) return n;
        double half = inc.Max(x => HalfOf(x.cat));
        n.Box = Math.Max(BoxHalf, half);
        if (InGrownSquare(i, j)) { OpenGate(n, inc); return n; }
        n.Buried = Buried(i, j);
        if (Raised(i, j)) n.ZH = n.Z + DeckRise * (Ramp(i) ? 0.5 : 1);
        if (IsCrossing(i, j))
        {
            n.Crossing = true;
            n.Box = CrossingBox;
            if (Raised(i, j)) n.ZV = n.Z - DeckDip;                                  // a street under the expressway
            else { n.ZV = n.Z + DeckRise; n.ZH = n.Z - DeckDip; }                    // a country road over the motorway
            return n;
        }
        n.LightOffset = R(i, j, 71, 0) * LightCycle;
        bool hArt = Mod(j, RS) == 4, vArt = Mod(i, RS) == 4;

        // Curves where a country or mountain road turns.
        if (inc.Count == 2 && n.Zone is Zone.Rural or Zone.Mountain && inc[0].horizontal != inc[1].horizontal)
        {
            var u1 = (NodePos(NodeIJ(inc[0].other).i, NodeIJ(inc[0].other).j) - n.Pos).Normalized;
            var u2 = (NodePos(NodeIJ(inc[1].other).i, NodeIJ(inc[1].other).j) - n.Pos).Normalized;
            n.Bend = true; n.Box = BendRadius;
            n.BendCenter = n.Pos + (u1 + u2) * BendRadius;
            return n;
        }
        if (inc.Count < 3) return n;
        if (Course != null) { ApplyCourse(n); return n; }

        bool allTwoWay = inc.All(x => OneWayOf(NodeIJ(x.id >> 1).i, NodeIJ(x.id >> 1).j, x.id & 1) == 0), big = false;
        if (n.Zone == Zone.City)
        {
            var set = n.Settlement;
            bool boulevard = inc.Any(x => x.cat is Cat.Boulevard or Cat.Express);
            bool main = inc.Any(x => x.cat == Cat.TownMain);
            bool country = inc.Any(x => x.cat is not (Cat.Street or Cat.Boulevard or Cat.TownMain or Cat.Express));
            var (ci, cj) = SettlementCentre(i, j);
            if (inc.Any(x => x.cat == Cat.Slip) && inc.Count >= 3 && allTwoWay && R(i, j, 79, 0) < 0.75)
            {
                n.Roundabout = true; big = true;   // where the slip road from the motorway comes into town
            }
            else if (country)
            {
                // Where the road from the country enters town, it keeps priority over the streets along the edge of town.
                n.Control = NodeControl.Stop;
                n.MajorHorizontal = inc.Any(x => x.horizontal && x.cat != Cat.Street);
            }
            else if (set == Settlement.Town && inc.Count == 4 && Math.Abs(i - ci) < 0.6 && Math.Abs(j - cj) < 0.6 && allTwoWay && R(i, j, 72, 0) < 0.75)
                n.Roundabout = true;   // the town's central roundabout
            else if (boulevard) n.Control = NodeControl.Light;
            else if (main)
            {
                double r = R(i, j, 73, 0);
                n.Control = r < 0.3 ? NodeControl.Light : r < 0.65 ? NodeControl.Stop : NodeControl.Yield;
                n.MajorHorizontal = inc.Any(x => x.horizontal && x.cat == Cat.TownMain);
            }
            else if (inc.Count == 4 && allTwoWay && !IsBoundary(i, j) && R(i, j, 74, 0) < 0.17)
                n.Roundabout = true;
            else
            {
                double r = R(i, j, 75, 0);
                n.Control = r < 0.3 ? NodeControl.Uncontrolled : r < 0.55 ? NodeControl.Stop : r < 0.75 ? NodeControl.Light : NodeControl.Yield;
                n.MajorHorizontal = R(i, j, 76, 0) < 0.5;
            }
        }
        else
        {
            // Out of town the regional road has priority; side roads have STOP or give-way signs. Some crossings
            // of two regional roads are roundabouts, many of them large; so is most junctions where a slip road
            // from the motorway comes in.
            bool forced = i == 36 && j == 20;
            bool slip = inc.Any(x => x.cat == Cat.Slip) && inc.Count >= 3 && allTwoWay && n.Zone == Zone.Rural;
            if (slip && R(i, j, 79, 0) < 0.75 || hArt && vArt && inc.Count == 4 && allTwoWay && n.Zone == Zone.Rural && (forced || R(i, j, 77, 0) < 0.6))
            {
                n.Roundabout = true;
                big = !forced && (slip || R(i, j, 79, 1) < 0.55);
            }
            else
            {
                n.Control = R(i, j, 78, 0) < 0.5 ? NodeControl.Stop : NodeControl.Yield;
                n.MajorHorizontal = hArt || !vArt;
                if (inc.Any(x => x.cat == Cat.Farm)) n.MajorHorizontal = inc.Any(x => x.horizontal && x.cat != Cat.Farm);
            }
        }
        if (n.Roundabout) { n.Box = big ? BigRingOut : RingOut; n.Control = NodeControl.Yield; }
        return n;
    }

    private static readonly string[] HNames =
    {
        "Av. Mohammed V", "Bd Zerktouni", "Rue Ibn Battouta", "Av. Hassan II", "Rue Al Massira", "Bd Anfa", "Rue Tarik Ibn Ziad",
        "Av. des FAR", "Rue de la Liberté", "Bd Moulay Ismaïl", "Rue Al Fida", "Rue Abou Bakr", "Rue Oued Sebou", "Rue Imam Malik"
    };
    private static readonly string[] VNames =
    {
        "Rue Atlas", "Rue Ifrane", "Rue Fès", "Rue Agadir", "Rue Chefchaouen", "Rue Ibn Sina", "Rue Moulay Youssef", "Rue Al Andalous",
        "Rue Tanger", "Rue Ibn Khaldoun", "Rue Al Jahid", "Rue Errachidia", "Rue Ouezzane", "Rue Al Moutanabbi"
    };
    private static readonly string[] BdNames =
    {
        "Bd Mohammed VI", "Bd de la Résistance", "Bd Al Massira Al Khadra", "Bd Abdelmoumen", "Bd Ghandi", "Bd Roudani",
        "Bd d'Anfa", "Bd Bir Anzarane", "Bd Al Qods", "Bd Hassan Ier"
    };

    private Edge? BuildEdge(int i, int j, int dir)
    {
        var cat = EdgeCat(i, j, dir);
        if (cat == Cat.None) return null;
        int bi = i + (dir == 0 ? 1 : 0), bj = j + (dir == 1 ? 1 : 0);
        var a = NodePos(i, j); var b = NodePos(bi, bj);
        var e = new Edge
        {
            Id = EdgeIdOf(i, j, dir), A = NodeId(i, j), B = NodeId(bi, bj), Horizontal = dir == 0,
            Dir = (b - a).Normalized, Length = Block, Structure = StructureOf(i, j, dir, cat)
        };
        int line = dir == 0 ? j : i, k = FloorDiv(line, RS);
        var na = GetNode(e.A); var nb = GetNode(e.B);
        double za = na.ZOn(dir == 0), zb = nb.ZOn(dir == 0);
        string town = SettlementName(i, j);
        switch (cat)
        {
            case Cat.Motorway:
            case Cat.Slip:
                e.Zone = Zone.Motorway; e.Half = MotorwayHalf; e.LaneOff = MotorwayLaneOff; e.Lanes = 2; e.Shoulder = 1.2; e.Median = 0.55;
                e.SpeedLimit = cat == Cat.Slip ? 80 : 120; e.Slip = cat == Cat.Slip;
                e.Name = cat == Cat.Slip ? $"Entrée de {(IsUrban(i, j) ? town : SettlementName(bi, bj))}" : $"A{Mod(k, 7) + 1} Autoroute";
                break;
            case Cat.Boulevard:
                e.Zone = Zone.City; e.Half = BoulevardHalf; e.LaneOff = BoulevardLaneOff; e.Lanes = 2; e.Shoulder = 4.0; e.Median = BoulevardMedian;
                e.Name = BdNames[Mod(line * 7 + (dir == 0 ? 3 : 0), BdNames.Length)];
                if (e.Tunnel) e.Shoulder = 0;
                else if (R(i, j, dir, 81) < 0.5) e.CrosswalkS = e.Length / 2;
                // Bus lanes along some boulevards (a whole avenue at a time), never where a tram runs (City.Rail.cs).
                // Junctions on a boulevard have lights, never a roundabout.
                e.BusLane = !e.Tunnel && R(line, dir, 6161) < 0.35 && R(line, dir, 5151) >= 0.3;
                break;
            case Cat.Express:
                e.Zone = Zone.City; e.Half = BoulevardHalf; e.LaneOff = BoulevardLaneOff; e.Lanes = 2; e.Shoulder = 0; e.Median = 0.5;
                e.SpeedLimit = 80;
                e.Name = "Voie express";
                break;
            case Cat.TownMain:
                e.Zone = Zone.City;
                e.Name = dir == 0 ? "Av. Mohammed V" : "Av. Hassan II";
                if (R(i, j, dir, 82) < 0.45) e.CrosswalkS = e.Length / 2;
                break;
            case Cat.Street:
            {
                e.Zone = Zone.City;
                e.OneWay = OneWayOf(i, j, dir);
                e.Name = dir == 0 ? HNames[Mod(j, HNames.Length)] : VNames[Mod(i, VNames.Length)];
                double r = R(i, j, dir, 83);
                if (e.OneWay == 0 && r < 0.05) { e.School = true; e.SpeedLimit = 30; e.CrosswalkS = e.Length / 2; }
                else if (e.OneWay == 0 && r < 0.1) e.SpeedLimit = 40;
                if (!e.HasCrosswalk && R(i, j, dir, 84) < 0.35) e.CrosswalkS = e.Length / 2;
                // A cycle lane along the right-hand kerb of half the one-way streets.
                e.CycleLane = e.OneWay != 0 && R(dir == 0 ? j : i, dir, 7171) < 0.5;
                break;
            }
            case Cat.Mountain:
                e.Zone = Zone.Mountain; e.Half = 3.0; e.LaneOff = 1.5; e.Shoulder = 1.4; e.SpeedLimit = 60; e.NoOvertake = true;
                e.Name = $"Route du col (R{700 + Mod(k * 13 + line, 90)})";
                break;
            case Cat.RuralEntry:
                e.Zone = Zone.Rural; e.Shoulder = 2.4; e.SpeedLimit = 60;
                e.Name = $"Route de {(IsUrban(i, j) ? town : SettlementName(bi, bj))}";
                break;
            case Cat.RuralMain:
                e.Zone = Zone.Rural; e.Shoulder = 2.4; e.SpeedLimit = 100;
                e.Name = dir == 0 ? $"N{Mod(k, 9) + 1} Route nationale" : $"R{300 + Mod(k * 3, 80)} Route régionale";
                break;
            case Cat.Farm:
                e.Zone = Zone.Rural; e.Half = 3.0; e.LaneOff = 1.5; e.Shoulder = 1.2; e.SpeedLimit = 60;
                e.Name = R(i, j, 85, 0) < 0.5 ? "Route du douar" : "Route de la ferme";
                break;
        }

        // A continuous line near the top of a hill (or on a steep grade): oncoming traffic is hidden.
        if (e.Zone == Zone.Rural && !e.Slip)
        {
            double Zl(int s) => dir == 0 ? ZAt(i + s, j) : ZAt(i, j + s);
            bool crestA = za > Zl(-1) + 0.6 && za > zb + 0.6, crestB = zb > Zl(2) + 0.6 && zb > za + 0.6;
            if (crestA || crestB || Math.Abs(za - zb) > 3 || na.Crossing || nb.Crossing) e.NoOvertake = true;
        }

        // Single-lane sections on steep mountain roads (a rock cut, an old bridge): uphill traffic has priority.
        if (Course == null && cat == Cat.Mountain && Math.Abs(za - zb) >= 2.0 && R(i, j, dir, 86) < 0.4
            && Incident(i, j).Count() == 2 && Incident(bi, bj).Count() == 2)
        {
            e.Narrow0 = e.Length / 2 - 11; e.Narrow1 = e.Length / 2 + 11;
            e.PriorityFrom = za < zb ? e.A : e.B;
        }
        // Road works now and then: one lane shut behind cones for a stretch. Whoever has the works on their side gives way
        // to oncoming traffic (the obstacle is in their lane); temporary yellow signs announce it.
        if (Course == null && !e.HasNarrow && e.OneWay == 0 && e.Lanes == 1 && e.Median == 0 && !e.Slip && !e.School && !e.HasCrosswalk
            && !e.BusLane && !e.CycleLane && e.Structure == Structure.None && e.Zone is Zone.Rural or Zone.City && e.Half >= 2.9
            && !na.Crossing && !nb.Crossing && !na.Roundabout && !nb.Roundabout && R(i, j, dir, 87) < (e.Zone == Zone.Rural ? 0.05 : 0.035))
        {
            double lo = na.Box + 17, hi = e.Length - nb.Box - 17, len = Math.Min(34, hi - lo);
            if (len >= 14)
            {
                double at = lo + (hi - lo - len) * R(i, j, dir, 88);
                e.Narrow0 = at; e.Narrow1 = at + len; e.Works = true;
                bool shutAB = R(i, j, dir, 89) < 0.5;   // the lane from A to B is the one shut
                e.NarrowLat = (shutAB ? -1 : 1) * (e.Half - NarrowHalf);
                e.PriorityFrom = shutAB ? e.B : e.A;
                e.Flagman = R(i, j, dir, 90) < 0.45;
            }
        }
        if (Course != null) ApplyCourse(e, i, j, dir);
        else DressRoadside(e, i, j, dir, cat, na, nb);
        return e;
    }

    // ================================================================ regions: heavy content, streaming

    private readonly Dictionary<long, RegionContent> _regions = new();
    private readonly HashSet<long> _loaded = new();
    private (int ri, int rj) _centre = (int.MinValue, 0);
    public List<Edge> LoadedEdges { get; } = new();
    public List<Node> LoadedNodes { get; } = new();
    /// <summary>The loaded junctions with traffic lights.</summary>
    public List<Node> LoadedLights { get; } = new();
    private readonly Dictionary<long, List<ParkedCar>> _parkedGrid = new();
    public int LoadRadius { get; set; } = 1;

    /// <summary>Content of a region, generated on first use and kept while it is near the driver.</summary>
    public RegionContent GetRegion(int ri, int rj)
    {
        long k = Key(ri, rj);
        if (_regions.TryGetValue(k, out var rc)) return rc;
        rc = GenerateRegion(ri, rj);
        _regions[k] = rc;
        return rc;
    }

    /// <summary>Loads the regions around a point (and forgets far ones). Returns true when the set changed.</summary>
    public bool UpdateStreaming(Vec2 p)
    {
        var c = RegionAt(p);
        if (c == _centre) return false;
        _centre = c;
        _loaded.Clear();
        LoadedEdges.Clear(); LoadedNodes.Clear(); LoadedLights.Clear(); _parkedGrid.Clear();
        for (int dj = -LoadRadius; dj <= LoadRadius; dj++)
            for (int di = -LoadRadius; di <= LoadRadius; di++)
            {
                var rc = GetRegion(c.ri + di, c.rj + dj);
                _loaded.Add(Key(rc.RI, rc.RJ));
                foreach (var id in rc.Edges) LoadedEdges.Add(Edges[id]);
                foreach (var id in rc.Nodes) LoadedNodes.Add(Nodes[id]);
                foreach (var pc in rc.Parked)
                {
                    long g = Key((int)Math.Floor(pc.X / 24), (int)Math.Floor(pc.Y / 24));
                    if (!_parkedGrid.TryGetValue(g, out var l)) _parkedGrid[g] = l = new();
                    l.Add(pc);
                }
            }
        foreach (var n in LoadedNodes) if (n.Control == NodeControl.Light && n.Degree >= 3 && !n.Roundabout) LoadedLights.Add(n);
        // Forget what is far behind: regions beyond three, cached roads beyond four regions.
        foreach (var k in _regions.Keys.ToList())
        {
            int ri = (int)(k >> 32), rj = (int)(uint)k;
            if (Math.Max(Math.Abs(ri - c.ri), Math.Abs(rj - c.rj)) > 3) _regions.Remove(k);
        }
        if (_nodes.Count > 6000)
        {
            foreach (var id in _nodes.Keys.ToList())
            {
                var (i, j) = NodeIJ(id); var (ri, rj) = RegionOfNode(i, j);
                if (Math.Max(Math.Abs(ri - c.ri), Math.Abs(rj - c.rj)) > 4) _nodes.Remove(id);
            }
            foreach (var id in _edges.Keys.ToList())
            {
                var (i, j) = NodeIJ(id >> 1); var (ri, rj) = RegionOfNode(i, j);
                if (Math.Max(Math.Abs(ri - c.ri), Math.Abs(rj - c.rj)) > 4) _edges.Remove(id);
            }
        }
        return true;
    }

    public IEnumerable<ParkedCar> ParkedNear(Vec2 p, double r)
    {
        int x0 = (int)Math.Floor((p.X - r) / 24), x1 = (int)Math.Floor((p.X + r) / 24);
        int y0 = (int)Math.Floor((p.Y - r) / 24), y1 = (int)Math.Floor((p.Y + r) / 24);
        for (int gy = y0; gy <= y1; gy++)
            for (int gx = x0; gx <= x1; gx++)
                if (_parkedGrid.TryGetValue(Key(gx, gy), out var l))
                    foreach (var pc in l) yield return pc;
    }

    private RegionContent GenerateRegion(int ri, int rj)
    {
        var rc = new RegionContent { RI = ri, RJ = rj };
        var rng = new Random((int)H(ri, rj, 91, 0));
        int i0 = ri * RS, j0 = rj * RS;
        for (int j = j0; j < j0 + RS; j++)
            for (int i = i0; i < i0 + RS; i++)
            {
                var n = NodeAt(i, j);
                if (n.Used) rc.Nodes.Add(n.Id);
                if (EdgeExists(i, j, 0)) rc.Edges.Add(EdgeIdOf(i, j, 0));
                if (EdgeExists(i, j, 1)) rc.Edges.Add(EdgeIdOf(i, j, 1));
            }
        GrownRegion(ri, rj, rc);
        foreach (var id in rc.Edges) GenerateSigns(Edges[id], rc.Signs);
        for (int j = j0; j < j0 + RS; j++)
            for (int i = i0; i < i0 + RS; i++)
            {
                if (InGrownSquare(i, j) && InGrownSquare(i + 1, j + 1)) continue;   // a grown town builds its own
                if (LotAt(i, j) != null) { GenerateLotCars(i, j, rc); continue; }
                if (FeatureAt(i, j).feature is not CellFeature.None and var f) { if (f == CellFeature.Park) AddPark(i, j, rc.Buildings); continue; }
                int built = rc.Buildings.Count;
                GenerateCell(i, j, rng, rc.Buildings);
                ClearRings(i, j, rc.Buildings, built);
            }
        foreach (var id in rc.Edges) GenerateParkedCars(Edges[id], rng, rc);
        return rc;
    }

    private double Inset(int i, int j, int dir)
    {
        var c = EdgeCat(i, j, dir);
        if (c == Cat.None || InTunnel(i, j, dir)) return 0;
        return HalfOf(c) + (c == Cat.Boulevard ? 4.0 : Sidewalk);
    }

    /// <summary>Nothing is built on a roundabout at a corner of block (i, j), nor right beside it.</summary>
    private void ClearRings(int i, int j, List<Building> list, int from)
    {
        foreach (var (a, b) in new[] { (i, j), (i + 1, j), (i, j + 1), (i + 1, j + 1) })
        {
            var n = NodeAt(a, b);
            if (!n.Roundabout) continue;
            double clear = n.Box + (n.Box > RingOut + 1 ? 5 : Sidewalk);
            for (int k = list.Count - 1; k >= from; k--)
            {
                var q = list[k];
                double dx = Math.Max(0, Math.Max(q.X - n.Pos.X, n.Pos.X - (q.X + q.W))), dy = Math.Max(0, Math.Max(q.Y - n.Pos.Y, n.Pos.Y - (q.Y + q.H)));
                if (dx * dx + dy * dy < clear * clear) list.RemoveAt(k);
            }
        }
    }

    private void GenerateCell(int ci, int cj, Random rng, List<Building> list)
    {
        var p = NodePos(ci, cj);
        bool urban = IsUrban(ci, cj) && IsUrban(ci + 1, cj) && IsUrban(ci, cj + 1) && IsUrban(ci + 1, cj + 1);
        if (urban)
        {
            var set = UrbanAt(ci, cj);
            if (set == Settlement.Village)
            {
                // Pisé houses round a little square.
                int count = 2 + rng.Next(3);
                for (int k = 0; k < count; k++)
                {
                    double w = 8 + rng.NextDouble() * 5, h = 7 + rng.NextDouble() * 5;
                    double x = p.X + 9 + rng.NextDouble() * (Block - 18 - w), y = p.Y + 9 + rng.NextDouble() * (Block - 18 - h);
                    if (list.Any(b => x < b.X + b.W + 2 && x + w + 2 > b.X && y < b.Y + b.H + 2 && y + h + 2 > b.Y)) continue;
                    list.Add(new Building(x, y, w, h, rng.Next(6), 3, 1));
                }
                return;
            }
            double l = Inset(ci, cj, 1), r = Inset(ci + 1, cj, 1), t = Inset(ci, cj, 0), b = Inset(ci, cj + 1, 0);
            // Where blocks have merged, some houses leave a yard behind them.
            if (l == 0 && R(ci, cj, 111, 0) < 0.6) l = 9;
            if (r == 0 && R(ci, cj, 111, 1) < 0.6) r = 9;
            if (t == 0 && R(ci, cj, 111, 2) < 0.6) t = 9;
            if (b == 0 && R(ci, cj, 111, 3) < 0.6) b = 9;
            double x0 = p.X + l, y0 = p.Y + t, w0 = Block - l - r, h0 = Block - t - b;
            bool boulevardFront = EdgeCat(ci, cj, 0) == Cat.Boulevard || EdgeCat(ci, cj + 1, 0) == Cat.Boulevard
                                  || EdgeCat(ci, cj, 1) == Cat.Boulevard || EdgeCat(ci + 1, cj, 1) == Cat.Boulevard;
            var (cx, cy) = SettlementCentre(ci, cj);
            double d = Math.Max(Math.Abs(ci + 0.5 - cx), Math.Abs(cj + 0.5 - cy));
            if (DistrictAt(ci, cj) == District.Industrial)
            {
                // Warehouses and workshops: one or two big sheds, each behind a yard for the lorries.
                int sheds = rng.Next(1, 3);
                bool along = w0 > h0;
                double len = along ? w0 : h0, at = 0;
                for (int k = 0; k < sheds; k++)
                {
                    double part = k == sheds - 1 ? len - at : len * (0.4 + rng.NextDouble() * 0.2);
                    double yard = 4 + rng.NextDouble() * 4;
                    if (along) list.Add(new Building(x0 + at + 2, y0 + yard, part - 4, h0 - yard - 2, rng.Next(6), 4, 1));
                    else list.Add(new Building(x0 + yard, y0 + at + 2, w0 - yard - 2, part - 4, rng.Next(6), 4, 1));
                    at += part;
                }
                return;
            }
            if (rng.NextDouble() < (set == Settlement.Big ? 0.07 : 0.1))
            {
                list.Add(new Building(x0, y0, w0, h0, 0, 1, 0));   // a park or garden square
                return;
            }
            int Floors()
            {
                int f = set switch
                {
                    Settlement.Big => d < 3.5 ? 6 + rng.Next(6) : d < 7 ? 3 + rng.Next(5) : 2 + rng.Next(4),
                    Settlement.Medium => d < 3 ? 3 + rng.Next(4) : 1 + rng.Next(4),
                    _ => 1 + rng.Next(3)
                };
                if (boulevardFront && set >= Settlement.Medium) f += 1 + rng.Next(2);
                return f;
            }
            int splits = rng.Next(2, 5);
            bool vertical = rng.Next(2) == 0;
            double s = vertical ? w0 : h0, acc = 0;
            for (int k = 0; k < splits; k++)
            {
                double part = k == splits - 1 ? s - acc : s / splits * (0.7 + rng.NextDouble() * 0.6);
                if (vertical) list.Add(new Building(x0 + acc, y0, part, h0, rng.Next(6), 0, Floors()));
                else list.Add(new Building(x0, y0 + acc, w0, part, rng.Next(6), 0, Floors()));
                acc += part;
            }
            return;
        }
        // Countryside: farmhouses well back from the roads; the odd stone house in the mountains.
        var zone = CellZone(ci, cj);
        if (zone is Zone.City) return;
        double chance = zone == Zone.Rural ? 0.32 : zone == Zone.Mountain ? 0.07 : 0;
        if (rng.NextDouble() > chance) return;
        {
            double w = 9 + rng.NextDouble() * 6, h = 8 + rng.NextDouble() * 5;
            double x = p.X + 17 + rng.NextDouble() * (Block - 34 - w), y = p.Y + 17 + rng.NextDouble() * (Block - 34 - h);
            list.Add(new Building(x, y, w, h, rng.Next(6), zone == Zone.Mountain ? 3 : 2, 1));
        }
    }

    private static bool WorksSign(string code) => code is "temp-works" or "temp-narrow" or "priority-oncoming" or "yield-oncoming";

    private void GenerateParkedCars(Edge e, Random rng, RegionContent rc)
    {
        if (!e.Street || e.Structure != Structure.None) return;
        foreach (int side in new[] { 1, -1 })
        {
            var reserved = KerbReservations(e.Id, side);
            bool skipSide = rng.NextDouble() > (e.School ? 0.2 : e.Boulevard ? 0.6 : 0.5);
            if (skipSide && reserved.Count == 0) continue;
            var r = e.Dir.Right * side;
            // Cars face the traffic on their side (or the one-way direction).
            var facing = e.OneWay != 0 ? e.Dir * e.OneWay : e.Dir * side;
            double s0 = Nodes[e.A].Box + 13, s1 = e.Length - Nodes[e.B].Box - 13;
            foreach (var rs in reserved)
                foreach (int end in new[] { -1, 1 })
                {
                    var q = Nodes[e.A].Pos + e.Dir * (rs + end * 5.4) + r * e.ParkLat;
                    rc.Parked.Add(new ParkedCar(q.X, q.Y, facing.Angle, rng.Next(8), e.Id, side));
                }
            for (double s = s0; s < s1; s += 5.6 + rng.NextDouble() * 1.6)
            {
                if (skipSide) break;
                if (reserved.Any(rs => Math.Abs(s - rs) < 9.9)) continue;
                if (e.HasCrosswalk && Math.Abs(s - e.CrosswalkS) < 8) continue;
                if (rng.NextDouble() < 0.22) { s += 3; continue; }
                var pos = Nodes[e.A].Pos + e.Dir * s + r * e.ParkLat;
                if (rc.Signs.Any(sg => !WorksSign(sg.Code) && Math.Abs(sg.X - pos.X) < 3.6 && Math.Abs(sg.Y - pos.Y) < 3.6)) continue;
                // Nobody parks along road works (the same draws are made as without them, so the rest of the town is as it would be).
                if (e.Works && s > e.Narrow0 - 30 && s < e.Narrow1 + 30) { rng.Next(8); continue; }
                if (rc.Signs.Any(sg => WorksSign(sg.Code) && Math.Abs(sg.X - pos.X) < 3.6 && Math.Abs(sg.Y - pos.Y) < 3.6)) { rng.Next(8); continue; }
                rc.Parked.Add(new ParkedCar(pos.X, pos.Y, facing.Angle, rng.Next(8), e.Id, side));
            }
        }
    }

    private void GenerateSigns(Edge e, List<SignPlacement> signs)
    {
        foreach (var from in new[] { e.A, e.B })
        {
            int to = e.Other(from);
            var fromNode = Nodes[from]; var toNode = Nodes[to];
            var d = (toNode.Pos - fromNode.Pos).Normalized;
            var r = d.Right;
            var rot = d.Angle;
            double side = e.Half + (e.Shoulder == 0 ? 0.5 : Math.Min(1.1, e.Shoulder * 0.5));
            double b0 = fromNode.Box, b1 = toNode.Box;
            Vec2 At(double s) => fromNode.Pos + d * s + r * side;

            if (!e.Allows(from))
            {
                signs.Add(Place(At(b0 + 2), "no-entry", rot));
                continue;
            }
            if (e.OneWay != 0) signs.Add(Place(At(b0 + 2), "one-way", rot));

            // Entering / leaving town and the motorway.
            if (fromNode.Zone == Zone.City && toNode.Zone != Zone.City) signs.Add(Place(At(b0 + 9), "agglo-end", rot));
            if (toNode.Zone == Zone.City && fromNode.Zone != Zone.City) signs.Add(Place(At(e.Length - b1 - 30), "agglo-start", rot));
            if (e.Slip && toNode.Zone == Zone.Motorway) signs.Add(Place(At(b0 + 9), "motorway", rot));
            if (e.Slip && fromNode.Zone == Zone.Motorway) signs.Add(Place(At(b0 + 4), "motorway-end", rot));
            // A level crossing on the next stretch of road: warned of some 90 m before.
            if (toNode.Edges.Count == 2 && toNode.Edges.First(id => id != e.Id) is var next && LevelCrossing(Edges[next]))
                signs.Add(Place(At(b0 + 12), "danger-level-crossing-barrier", rot));

            // Speed limits wherever they change.
            bool change = fromNode.Edges.Any(id => id != e.Id && Edges[id].SpeedLimit != e.SpeedLimit && (!fromNode.Crossing || Edges[id].Horizontal == e.Horizontal));
            if (change || (e.SpeedLimit != 60 && e.Street))
                signs.Add(Place(At(b0 + 5), $"speed-{e.SpeedLimit}", rot));
            if (e.School) signs.Add(Place(At(b0 + 11), "danger-children", rot));
            if (e.HasCrosswalk)
            {
                double s = from == e.A ? e.CrosswalkS : e.Length - e.CrosswalkS;
                signs.Add(Place(At(s - CrosswalkHalf - 1.5), "pedestrian-crossing", rot));
            }
            if (e.NoOvertake && fromNode.Edges.Any(id => id != e.Id && !Edges[id].NoOvertake) && e.Zone != Zone.Mountain)
                signs.Add(Place(At(b0 + 14), "no-overtaking", rot));
            if (e.Zone == Zone.Mountain && fromNode.Edges.Any(id => Edges[id].Zone != Zone.Mountain))
                signs.Add(Place(At(b0 + 14), "no-overtaking", rot));
            if (e.Zone == Zone.Mountain && toNode.Z < fromNode.Z - 1.5 && R(fromNode.I, fromNode.J, toNode.I, 95) < 0.35)
                signs.Add(Place(At(b0 + 20), "danger-descent", rot));
            if (e.Zone == Zone.Rural && !e.Slip && R(e.Id, 0, 96, 0) < 0.3)
                signs.Add(Place(At(b0 + 22), "danger-animals", rot));
            RoadsideSigns(e, from, toNode, b0, At, rot, signs);

            if (e.HasNarrow)
            {
                double n0 = from == e.A ? e.Narrow0 : e.Length - e.Narrow1;
                if (e.Works)
                {
                    signs.Add(Place(At(Math.Max(b0 + 2, n0 - 26)), "temp-works", rot));
                    signs.Add(Place(At(Math.Max(b0 + 5, n0 - 21)), e.Zone == Zone.City ? "speed-30" : "speed-50", rot));
                    signs.Add(Place(At(Math.Max(b0 + 8, n0 - 16)), "temp-narrow", rot));
                }
                else signs.Add(Place(At(n0 - 32), "danger-narrow", rot));
                if (!e.Flagman) signs.Add(Place(At(n0 - 7), e.PriorityFrom == from ? "priority-oncoming" : "yield-oncoming", rot));
            }

            // Bends on country and mountain roads.
            if (toNode.Bend && e.Zone != Zone.City && e.Length - b1 - 30 > b0)
            {
                var outE = Edges[toNode.Edges.First(id => id != e.Id)];
                var dOut = (Nodes[outE.Other(to)].Pos - toNode.Pos).Normalized;
                signs.Add(Place(At(e.Length - b1 - 30), Vec2.Cross(d, dOut) > 0 ? "danger-bend-right" : "danger-bend-left", rot));
            }

            if (toNode.Roundabout)
            {
                signs.Add(Place(At(e.Length - b1 - 28), "danger-roundabout", rot));
                signs.Add(Place(At(e.Length - b1 - 1.5), "yield", rot));
                signs.Add(Place(At(e.Length - b1 - 4.5), "roundabout-mandatory", rot));
                continue;
            }
            var ctrl = SignedControlFor(toNode, d);
            var stopPos = At(e.Length - b1 - 1.5);
            switch (ctrl)
            {
                case ApproachControl.Stop: signs.Add(Place(stopPos, "stop", rot)); break;
                case ApproachControl.Yield: signs.Add(Place(stopPos, "yield", rot)); break;
                case ApproachControl.Major: signs.Add(Place(At(e.Length - 22), "priority-road", rot)); break;
                case ApproachControl.PriorityRight: signs.Add(Place(At(e.Length - 22), "danger-priority-right", rot)); break;
                case ApproachControl.Light:
                    var lp = toNode.Pos - d * (b1 + 0.8) + r * (e.Half + 0.6);
                    signs.Add(new SignPlacement(lp.X, lp.Y, "light", rot, toNode.Id));
                    break;
            }
        }
    }

    /// <summary>Every sign code the generator can place (for the renderer's artwork).</summary>
    public static readonly string[] SignCodes =
    {
        "no-entry", "one-way", "agglo-end", "agglo-start", "motorway", "motorway-end", "speed-30", "speed-40", "speed-60", "speed-80",
        "speed-100", "speed-120", "danger-children", "pedestrian-crossing", "no-overtaking", "danger-descent", "danger-animals",
        "danger-narrow", "priority-oncoming", "yield-oncoming", "danger-bend-right", "danger-bend-left", "danger-roundabout", "yield",
        "roundabout-mandatory", "stop", "priority-road", "danger-priority-right", "danger-level-crossing-barrier",
        "temp-works", "temp-narrow", "speed-50", "danger-bumps", "toll", "speed-camera"
    };

    private static SignPlacement Place(Vec2 p, string code, double rot) => new(p.X, p.Y, code, rot);

    // ================================================================ rules

    /// <summary>A police officer directing a junction: his signals replace its lights, signs and right of way (see Simulation.UpdateTrafficOfficer).</summary>
    public sealed class Direction
    {
        public required int Node;
        /// <summary>The road whose turn it is: the one along x, or the one along y.</summary>
        public bool Horizontal;
        /// <summary>Green: side-on to that road, arms out. Amber: his arm goes up. Red: everybody waits while the junction empties.</summary>
        public LightColor Phase = LightColor.Green;
        public double Since;
    }

    /// <summary>The junction an officer is directing at the moment, if any.</summary>
    public Direction? Directed { get; set; }

    /// <summary>What holds for traffic arriving at a junction now. Where an officer directs it, his signals count as its lights.</summary>
    public ApproachControl ControlFor(Node n, Vec2 dirIn) => Directed?.Node == n.Id ? ApproachControl.Light : SignedControlFor(n, dirIn);

    /// <summary>What the signs, lights and markings say.</summary>
    private static ApproachControl SignedControlFor(Node n, Vec2 dirIn)
    {
        if (n.Roundabout) return ApproachControl.Yield;
        if (n.Degree <= 2) return ApproachControl.Free;
        bool horizontal = Along(n, dirIn);
        return n.Control switch
        {
            NodeControl.Uncontrolled => ApproachControl.PriorityRight,
            NodeControl.Stop => horizontal == n.MajorHorizontal ? ApproachControl.Major : ApproachControl.Stop,
            NodeControl.Yield => horizontal == n.MajorHorizontal ? ApproachControl.Major : ApproachControl.Yield,
            NodeControl.Light => ApproachControl.Light,
            _ => ApproachControl.Free
        };
    }

    public LightColor LightFor(Node n, Vec2 dirIn, double time)
    {
        if (Directed is { } o && o.Node == n.Id)
            return o.Horizontal == Along(n, dirIn) ? o.Phase : LightColor.Red;
        if (n.Control != NodeControl.Light) return LightColor.Green;
        bool horizontal = Along(n, dirIn);
        double t = (time + n.LightOffset) % LightCycle;
        // [0,9) H green, [9,12) H amber, [12,13.5) all red, [13.5,22.5) V green, [22.5,25.5) V amber, [25.5,27) all red
        if (horizontal)
            return t < 9 ? LightColor.Green : t < 12 ? LightColor.Amber : LightColor.Red;
        return t is >= 13.5 and < 22.5 ? LightColor.Green : t is >= 22.5 and < 25.5 ? LightColor.Amber : LightColor.Red;
    }

    /// <summary>How long the light for this direction has been red (0 if not red).</summary>
    public double RedFor(Node n, Vec2 dirIn, double time)
    {
        if (LightFor(n, dirIn, time) != LightColor.Red) return 0;
        if (Directed is { } o && o.Node == n.Id) return o.Horizontal == Along(n, dirIn) ? time - o.Since : 99;
        bool horizontal = Along(n, dirIn);
        double t = (time + n.LightOffset) % LightCycle;
        if (horizontal) return t - 12;
        return t >= 25.5 ? t - 25.5 : t + 1.5;
    }

    /// <summary>True when an arrival from <paramref name="otherDirIn"/> has priority over one from <paramref name="myDirIn"/>.</summary>
    public bool HasPriorityOver(Node n, Vec2 otherDirIn, Vec2 myDirIn)
    {
        if (n.Roundabout) return false; // on a roundabout, those already on the ring have priority (see RingClear)
        var mine = ControlFor(n, myDirIn);
        var theirs = ControlFor(n, otherDirIn);
        switch (mine)
        {
            case ApproachControl.Stop:
            case ApproachControl.Yield:
                return theirs == ApproachControl.Major;
            case ApproachControl.PriorityRight:
                // The other comes from my right when its travel direction is minus my right-hand normal.
                return Vec2.Dot(otherDirIn, -myDirIn.Right) > 0.9;
            default:
                return false;
        }
    }

    // ================================================================ roundabouts

    /// <summary>Direction of travel on the ring at point p (anticlockwise on the map: the island on the driver's left).</summary>
    public static Vec2 RingTangent(Node n, Vec2 p)
    {
        var u = (p - n.Pos).Normalized;
        return new Vec2(u.Y, -u.X);
    }

    /// <summary>Where a lane at <paramref name="offset"/> from an approach centreline meets the ring's lane.</summary>
    public static Vec2 RingEntry(Node n, Vec2 dirIn, double offset)
        => n.Pos - dirIn * Math.Sqrt(RingLaneOf(n) * RingLaneOf(n) - offset * offset) + dirIn.Right * offset;

    public static Vec2 RingExit(Node n, Vec2 dirOut, double offset)
        => n.Pos + dirOut * Math.Sqrt(RingLaneOf(n) * RingLaneOf(n) - offset * offset) + dirOut.Right * offset;

    // ================================================================ spatial

    /// <summary>Which of the two roads of a <see cref="Node.Crossing"/> the learner is on: the one along x, or the one along y.</summary>
    public bool? LearnerAlongX { get; set; }

    /// <param name="alongX">Where two roads cross at different heights: which one is meant (by default the learner's).</param>
    public Location Locate(Vec2 p, bool? alongX = null)
    {
        var loc = LocateStreets(p, alongX ?? LearnerAlongX);
        if (loc.Surface == Surface.Road) return loc;
        var lot = LotSurface(p, loc.Surface);
        if (lot != null) return new Location { Surface = lot.Value, NodeId = -1, EdgeId = -1 };
        return loc;
    }

    private Location LocateStreets(Vec2 p, bool? alongX)
    {
        if (LocateGrown(p) is { } grown) return grown;
        int i = (int)Math.Round(p.X / Block);
        int j = (int)Math.Round(p.Y / Block);
        var best = new Location { Surface = Surface.Building, NodeId = -1, EdgeId = -1 };

        var n = NodeAt(i, j);
        if (n.Used)
        {
            var d = p - n.Pos;
            double box = n.Box;
            double verge = n.Edges.Max(id => Edges[id].Shoulder);
            if (n.Crossing)
            {
                if (Math.Abs(d.X) <= box && Math.Abs(d.Y) <= box)
                {
                    bool h = alongX ?? n.ZH < n.ZV;
                    var road = Edges[n.Edges.First(id => Edges[id].Horizontal == h)];
                    double off = Math.Abs(h ? d.Y : d.X);
                    bool below = n.ZOn(h) < n.ZOn(!h);
                    return new Location
                    {
                        NodeId = n.Id, EdgeId = -1,   // above, the parapets stand right beside the carriageway
                        Surface = off <= road.Half ? Surface.Road : below && off <= road.Half + road.Shoulder ? Surface.Sidewalk : Surface.Building
                    };
                }
            }
            else if (n.Roundabout)
            {
                double r = d.Length;
                if (r <= RingInOf(n)) return new Location { Surface = Surface.Building, NodeId = n.Id, EdgeId = -1 };
                if (r <= RingOutOf(n)) return new Location { Surface = Surface.Road, NodeId = n.Id, EdgeId = -1 };
                if (Math.Abs(d.X) <= box && Math.Abs(d.Y) <= box)
                {
                    foreach (var id in n.Edges)
                    {
                        var e = Edges[id];
                        double lat = Vec2.Dot(d, e.Dir.Right);
                        if (Math.Abs(lat) <= e.Half) return new Location { Surface = Surface.Road, NodeId = n.Id, EdgeId = -1 };
                    }
                    return new Location { Surface = Surface.Sidewalk, NodeId = n.Id, EdgeId = -1 };
                }
            }
            else if (n.Bend && Math.Abs(d.X) <= box && Math.Abs(d.Y) <= box)
            {
                double half = n.Edges.Max(id => Edges[id].Half);
                double off = Math.Abs(Vec2.Dist(p, n.BendCenter) - BendRadius);
                if (off <= half) return new Location { Surface = Surface.Road, NodeId = n.Id, EdgeId = -1 };
                if (off <= half + verge) return new Location { Surface = Surface.Sidewalk, NodeId = n.Id, EdgeId = -1 };
                return new Location { Surface = Surface.Building, NodeId = -1, EdgeId = -1 };
            }
            else if (Math.Abs(d.X) <= box && Math.Abs(d.Y) <= box)
                return new Location { Surface = Surface.Road, NodeId = n.Id, EdgeId = -1 };
            if (n.Crossing) { }
            else if (Math.Abs(d.X) <= box + verge && Math.Abs(d.Y) <= box + verge)
                best = new Location { Surface = Surface.Sidewalk, NodeId = n.Id, EdgeId = -1 };
            else if (n.Zone != Zone.City && !n.Roundabout && !n.Bend && n.Degree >= 3
                     && Math.Abs(d.X) <= box + CornerCut && Math.Abs(d.Y) <= box + CornerCut
                     && Math.Abs(d.X) + Math.Abs(d.Y) <= 2 * box + CornerCut)
                best = new Location { Surface = Surface.Sidewalk, NodeId = n.Id, EdgeId = -1 };
        }

        int fi = (int)Math.Floor(p.X / Block);
        int fj = (int)Math.Floor(p.Y / Block);
        Span<int> candidates = stackalloc int[2];
        candidates[0] = EdgeExists(fi, j, 0) ? EdgeIdOf(fi, j, 0) : -1;
        candidates[1] = EdgeExists(i, fj, 1) ? EdgeIdOf(i, fj, 1) : -1;
        foreach (var eid in candidates)
        {
            if (eid < 0) continue;
            var e = Edges[eid];
            var a = Nodes[e.A].Pos;
            double s = Vec2.Dot(p - a, e.Dir);
            if (s < 0 || s > e.Length) continue;
            double lat = Vec2.Dot(p - a, e.Dir.Right);
            double half = e.HalfAt(s);
            if (Math.Abs(lat - e.LatAt(s)) <= half)
            {
                // A raised central reservation, open at the junctions and at zebra crossings.
                if (e.Median > 0 && Math.Abs(lat) < e.Median && s > Nodes[e.A].Box + 0.5 && s < e.Length - Nodes[e.B].Box - 0.5
                    && !(e.HasCrosswalk && Math.Abs(s - e.CrosswalkS) < 2.5))
                    return new Location { Surface = Surface.Building, EdgeId = eid, NodeId = -1, S = s, Lat = lat, Median = true };
                // The islands between the booths of a toll plaza.
                if (e.Toll && TollIsland(e, s, lat))
                    return new Location { Surface = Surface.Building, EdgeId = eid, NodeId = -1, S = s, Lat = lat, Toll = true };
                return new Location { Surface = Surface.Road, EdgeId = eid, NodeId = -1, S = s, Lat = lat };
            }
            // Road works: the shut lane is cones and barriers.
            if (e.Works && Math.Abs(lat) <= e.Half && s >= e.Narrow0 && s <= e.Narrow1)
                return new Location { Surface = Surface.Building, EdgeId = eid, NodeId = -1, S = s, Lat = lat, Works = true };
            bool narrowHere = half < e.Half && !e.Works; // parapets / rock walls: no verge
            if (!narrowHere && Math.Abs(lat) <= half + e.Shoulder && best.Surface == Surface.Building)
                best = new Location { Surface = Surface.Sidewalk, EdgeId = eid, NodeId = -1, S = s, Lat = lat };
        }
        return best;
    }

    // ================================================================ elevation

    /// <summary>Height of the road along an edge: level in the junction boxes, a grade that eases in and out between them.</summary>
    public double EdgeZ(Edge e, double s)
    {
        var a = Nodes[e.A]; var b = Nodes[e.B];
        double za = a.ZOn(e.Horizontal), zb = b.ZOn(e.Horizontal);
        if (za == zb) return za;
        double s0 = a.Box, s1 = e.Length - b.Box;
        double t = MathUtil.Clamp((s - s0) / (s1 - s0), 0, 1);
        return za + (zb - za) * (t + (t * t * (3 - 2 * t) - t) * GradeEase);
    }
    /// <summary>0: a straight ramp with a kink at each end; 1: an S-curve (steeper in the middle).</summary>
    public const double GradeEase = 0.4;

    /// <summary>Ground height: roads and verges follow the road; elsewhere the terrain between the nodes.</summary>
    /// <param name="alongX">See <see cref="Locate"/>.</param>
    public double HeightAt(Vec2 p, bool? alongX = null)
    {
        var loc = Locate(p, alongX);
        if (loc.EdgeId >= 0) return EdgeZ(Edges[loc.EdgeId], loc.S);
        if (loc.NodeId >= 0) { var n = Nodes[loc.NodeId]; return n.Crossing ? n.ZOn(alongX ?? LearnerAlongX ?? n.ZH < n.ZV) : n.ZH; }
        double fx = p.X / Block, fy = p.Y / Block;
        int i = (int)Math.Floor(fx), j = (int)Math.Floor(fy);
        double tx = fx - i, ty = fy - j;
        double z0 = ZAt(i, j) * (1 - tx) + ZAt(i + 1, j) * tx;
        double z1 = ZAt(i, j + 1) * (1 - tx) + ZAt(i + 1, j + 1) * tx;
        return z0 * (1 - ty) + z1 * ty;
    }

    /// <summary>The same for someone heading <paramref name="dir"/>: at a crossing on two levels, the road they are on.</summary>
    public double HeightAt(Vec2 p, Vec2 dir) => HeightAt(p, Math.Abs(dir.X) > Math.Abs(dir.Y));

    /// <summary>Rise per metre travelled along <paramref name="dir"/> at p (positive uphill).</summary>
    public double GradeAt(Vec2 p, Vec2 dir, bool? alongX = null)
    {
        bool x = alongX ?? Math.Abs(dir.X) > Math.Abs(dir.Y);
        return (HeightAt(p + dir * 1.5, x) - HeightAt(p - dir * 1.5, x)) / 3.0;
    }

    // ================================================================ routing

    /// <summary>
    /// Shortest legal route from <paramref name="start"/> (arrived from <paramref name="cameFrom"/>, so no U-turn)
    /// to any node in <paramref name="goals"/> (A* over the endless grid). Returns the node sequence including start, or null.
    /// </summary>
    public List<int>? Route(int start, int cameFrom, IReadOnlyCollection<int> goals, int maxExpand = 60000)
    {
        if (goals.Contains(start)) return new List<int> { start };
        var gpos = goals.Select(g => Nodes[g].Pos).ToList();
        double Hn(int n)
        {
            var p = Nodes[n].Pos; double best = double.MaxValue;
            foreach (var g in gpos) best = Math.Min(best, Math.Abs(p.X - g.X) + Math.Abs(p.Y - g.Y));
            return best;
        }
        var dist = new Dictionary<(int n, int prev), double>();
        var parent = new Dictionary<(int n, int prev), (int n, int prev)>();
        var pq = new PriorityQueue<(int n, int prev), double>();
        var s0 = (start, cameFrom);
        dist[s0] = 0; pq.Enqueue(s0, Hn(start));
        int expanded = 0;
        while (pq.TryDequeue(out var cur, out var f))
        {
            double d = dist[cur];
            if (f - Hn(cur.n) > d + 1e-6) continue;
            if (++expanded > maxExpand) return null;
            if (goals.Contains(cur.n) && cur != s0)
            {
                var path = new List<int>();
                var x = cur;
                while (true)
                {
                    path.Add(x.n);
                    if (x == s0) break;
                    x = parent[x];
                }
                path.Reverse();
                return path;
            }
            foreach (var eid in Nodes[cur.n].Edges)
            {
                var e = Edges[eid];
                int m = e.Other(cur.n);
                if (m == cur.prev || !e.Allows(cur.n) || NoWay(cur.prev, cur.n, m)) continue;
                var nx = (m, cur.n);
                double nd = d + e.Length + (cur.prev >= 0 && IsTurn(cur.prev, cur.n, m) ? 15 : 0);
                if (!dist.TryGetValue(nx, out var old) || nd < old)
                {
                    dist[nx] = nd; parent[nx] = cur; pq.Enqueue(nx, nd + Hn(m));
                }
            }
        }
        return null;
    }

    /// <summary>One cannot turn off where two roads cross at different heights.</summary>
    public bool NoWay(int prev, int n, int next) => prev >= 0 && Nodes[n].Crossing && IsTurn(prev, n, next);

    public bool IsTurn(int a, int b, int c)
    {
        var d1 = (Nodes[b].Pos - Nodes[a].Pos).Normalized;
        var d2 = (Nodes[c].Pos - Nodes[b].Pos).Normalized;
        return Vec2.Dot(d1, d2) < 0.5;
    }

    /// <summary>A random legal walk with no U-turns, used for background traffic. <paramref name="allowed"/> filters edges.</summary>
    public List<int> RandomWalk(Random rng, int start, int cameFrom, int length, Func<Edge, bool>? allowed = null)
    {
        var list = new List<int> { start };
        int prev = cameFrom, cur = start;
        for (int k = 0; k < length; k++)
        {
            var options = Nodes[cur].Edges.Select(id => Edges[id])
                .Where(e => e.Allows(cur) && e.Other(cur) != prev && !NoWay(prev, cur, e.Other(cur)) && (allowed == null || allowed(e))).Select(e => e.Other(cur)).ToList();
            if (options.Count == 0) break;
            int next = options[rng.Next(options.Count)];
            list.Add(next);
            prev = cur; cur = next;
        }
        return list;
    }
}

/// <summary>Nodes by id, built on first access.</summary>
public sealed class NodeTable
{
    private readonly City _c;
    internal NodeTable(City c) => _c = c;
    public Node this[int id] => _c.GetNode(id);
}

/// <summary>Edges by id, built on first access.</summary>
public sealed class EdgeTable
{
    private readonly City _c;
    internal EdgeTable(City c) => _c = c;
    public Edge this[int id] => _c.GetEdge(id);
}
