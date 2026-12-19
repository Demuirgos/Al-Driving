namespace ElDriving.Sim;

/// <summary>
/// What stands on and beside the open roads of a free drive: speed bumps (dos-d'âne) in towns, villages and where a country
/// road comes into town; fixed speed cameras on main roads, at town entrances and on the motorway; and toll plazas across the
/// motorway, where the carriageway widens to three booths each way and narrows again to two lanes. All of it is a pure function
/// of the seed and the place, like the rest of the world; the practice courses have none of it.
/// </summary>
public sealed partial class City
{
    // ---- speed bumps

    /// <summary>A bump is a rounded hump this long (along the road) and this high, m.</summary>
    public const double BumpLength = 3.6, BumpHeight = 0.09;

    // ---- toll plazas

    /// <summary>Half width of the carriageway at the booths, m: three booth lanes and their islands on each side.</summary>
    public const double TollHalf = 15.4;
    /// <summary>The road is at its full plaza width within this distance of the booths, and back to normal beyond TollTaper.</summary>
    public const double TollFull = 12, TollTaper = 28;
    /// <summary>Half length of a booth island, m.</summary>
    public const double TollIslandHalf = 7;
    /// <summary>Where the barrier arm stands, past the middle of the booths in the direction of travel, m.</summary>
    public const double TollBarrier = 2.5;
    /// <summary>Booth lanes each side, from the median out; lane 0 is for vehicles with a télépéage badge only.</summary>
    public const int TollLanes = 3;
    public const double TollLaneWidth = 3.2, TollIslandWidth = 1.6;

    /// <summary>The middle of booth lane k, from the centreline (on the right of the direction of travel).</summary>
    public static double TollLaneLat(int k) => 0.55 + TollIslandWidth + TollLaneWidth / 2 + k * (TollLaneWidth + TollIslandWidth);

    /// <summary>The booth lane at a distance from the centreline, or -1 between them.</summary>
    public static int TollLaneAt(double lat)
    {
        for (int k = 0; k < TollLanes; k++) if (Math.Abs(lat - TollLaneLat(k)) <= TollLaneWidth / 2) return k;
        return -1;
    }

    /// <summary>The plaza widens the carriageway: smoothly from TollTaper to TollFull metres either side of the booths.</summary>
    public static double TollHalfAt(Edge e, double s)
    {
        double d = Math.Abs(s - e.TollS);
        if (d <= TollFull) return TollHalf;
        if (d >= TollTaper) return e.Half;
        double t = (TollTaper - d) / (TollTaper - TollFull);
        return e.Half + (TollHalf - e.Half) * t * t * (3 - 2 * t);
    }

    /// <summary>On one of the islands that carry the booths (either side of the centreline)?</summary>
    public static bool TollIsland(Edge e, double s, double lat)
    {
        if (Math.Abs(s - e.TollS) > TollIslandHalf) return false;
        double a = Math.Abs(lat);
        for (int k = 0; k < TollLanes; k++)
        {
            double inner = TollLaneLat(k) - TollLaneWidth / 2;   // the island on the left of lane k: its booth window faces the driver
            if (a >= inner - TollIslandWidth && a < inner) return true;
        }
        return false;
    }

    private readonly Dictionary<(int window, int j), int> _tollChoice = new();

    /// <summary>
    /// A plaza on the motorway edge (i, j) going along x: at most one in every window of 24 blocks of a motorway row, at the
    /// plain spot nearest the window's middle. On the grand tour's row the window is centred between the two cities.
    /// </summary>
    private bool TollAt(int i, int j)
    {
        if (Course != null || EdgeCat(i, j, 0) != Cat.Motorway) return false;
        int off = j == 12 ? 9 : (int)(H(j, 0, 152, 0) % 24);
        int window = (int)Math.Floor((i + off) / 24.0);
        if (!_tollChoice.TryGetValue((window, j), out int chosen))
        {
            chosen = int.MinValue;
            int centre = window * 24 - off + 12;
            for (int d = 0; d < 12 && chosen == int.MinValue; d++)
                foreach (int c in d == 0 ? new[] { centre } : new[] { centre - d, centre + d })
                    if (TollFits(c, j)) { chosen = c; break; }
            _tollChoice[(window, j)] = chosen;
        }
        return chosen == i;
    }

    /// <summary>Room for a plaza on edge (i, j): plain motorway on it and on the block either side, with no junction or slip road at their ends.</summary>
    private bool TollFits(int i, int j)
    {
        for (int k = -1; k <= 2; k++)
        {
            int ni = i + k;
            if (Incident(ni, j).Count() != 2) return false;
            if (k is 0 or 1 && GetNode(NodeId(ni, j)).Crossing) return false;
            if (k < 2 && (EdgeCat(ni, j, 0) != Cat.Motorway || StructureOf(ni, j, 0, Cat.Motorway) != Structure.None)) return false;
        }
        return true;
    }

    // ---- dressing a road

    /// <summary>Bumps, a camera or a toll plaza on a grid road, after its kind, width and rules are settled.</summary>
    private void DressRoadside(Edge e, int i, int j, int dir, Cat cat, Node na, Node nb)
    {
        if (cat == Cat.Motorway && dir == 0)
        {
            if (TollAt(i, j)) { e.TollS = e.Length / 2; e.SpeedLimit = 40; return; }
            // The limit steps down towards a plaza: 80, then 60 in the last block before it.
            if (TollAt(i - 1, j) || TollAt(i + 1, j)) { e.SpeedLimit = 60; e.NearToll = true; }
            else if (TollAt(i - 2, j) || TollAt(i + 2, j)) e.SpeedLimit = 80;
        }
        bool plain = e.Structure == Structure.None && !e.HasNarrow && !na.Crossing && !nb.Crossing && RailKind(e) == 0;
        double r = R(i, j, dir, 140);
        switch (cat)
        {
            case Cat.Street:
                // Near every school; in a fair share of quiet streets, more in villages.
                if (!plain || e.BusLane) break;
                if (e.School) SetBump(e, e.Length / 2 - 11, na, nb);
                else if (r < (na.Settlement == Settlement.Village ? 0.32 : 0.11)) SetBump(e, e.Length * (0.3 + 0.4 * R(i, j, dir, 141)), na, nb);
                break;
            case Cat.TownMain:
                if (plain && r < 0.08) SetBump(e, e.Length * (0.3 + 0.4 * R(i, j, dir, 141)), na, nb);
                break;
            case Cat.RuralEntry:
                // Where the country road comes into town: a bump just past the town sign, and often a camera before it.
                if (!plain) break;
                bool intoB = nb.Zone == Zone.City && na.Zone != Zone.City, intoA = na.Zone == Zone.City && nb.Zone != Zone.City;
                if (!intoA && !intoB) break;
                if (r < 0.45) SetBump(e, intoB ? e.Length - nb.Box - 16 : na.Box + 16, na, nb);
                if (R(i, j, dir, 142) < 0.2) SetCamera(e, intoB ? e.Length - nb.Box - 36 : na.Box + 36, intoB ? e.A : e.B);
                break;
            case Cat.RuralMain:
                if (plain && r < 0.06) SetCamera(e, e.Length * 0.6, R(i, j, dir, 143) < 0.5 ? e.A : e.B);
                break;
            case Cat.Boulevard:
                if (plain && !e.Tunnel && r < 0.05) SetCamera(e, e.Length * 0.55, R(i, j, dir, 143) < 0.5 ? e.A : e.B);
                break;
            case Cat.Express:
            case Cat.Motorway:
                if (!e.Toll && e.SpeedLimit >= 80 && !na.Crossing && !nb.Crossing && r < (cat == Cat.Express ? 0.06 : 0.035))
                    SetCamera(e, e.Length * 0.6, R(i, j, dir, 143) < 0.5 ? e.A : e.B);
                break;
        }
    }

    /// <summary>A bump at s, unless it would land in a junction or on a zebra crossing.</summary>
    private static void SetBump(Edge e, double s, Node na, Node nb)
    {
        if (s < na.Box + 9 || s > e.Length - nb.Box - 9) return;
        if (e.HasCrosswalk && Math.Abs(s - e.CrosswalkS) < 6) return;
        e.BumpS = s;
    }

    private static void SetCamera(Edge e, double s, int from)
    {
        e.CameraS = s;
        e.CameraFrom = from;
    }

    /// <summary>A road of a grown town: bumps in its quiet streets and lanes, and by its schools.</summary>
    private static void DressGrownRoadside(Edge e, double r)
    {
        if (e.Zone != Zone.City || e.Median > 0 || e.Length < 50) return;
        double s = e.Length * (0.3 + 0.4 * ((r * 7.31) % 1));
        if (e.School) s = e.Length / 2 - 11;
        else if (r > (e.Half < 3 ? 0.2 : 0.11)) return;
        if (s < 18 || s > e.Length - 18 || e.HasCrosswalk && Math.Abs(s - e.CrosswalkS) < 6) return;
        e.BumpS = s;
    }

    /// <summary>The signs that go with them, for a driver leaving node <paramref name="from"/> (see GenerateSigns).</summary>
    private void RoadsideSigns(Edge e, int from, Node toNode, double b0, Func<double, Vec2> at, double rot, List<SignPlacement> signs)
    {
        double Along(double sFromA) => from == e.A ? sFromA : e.Length - sFromA;
        if (e.HasBump)
        {
            double s = Along(e.BumpS);
            // Far enough ahead to slow down, clear of the signs at the start of the road.
            double place = Math.Max(b0 + 15, s - 20);
            if (place < s - 5) signs.Add(Place(at(place), "danger-bumps", rot));
        }
        if (e.HasCamera && e.CameraFrom == from)
            signs.Add(Place(at(Math.Max(b0 + 7, Along(e.CameraS) - 30)), "speed-camera", rot));
        // A toll plaza on this road or the next two: announced from two blocks away.
        if (e.Zone == Zone.Motorway && !e.Slip && !e.Toll)
        {
            var next = NextAlong(e, toNode);
            if (next is { Toll: true } || next != null && NextAlong(next, Nodes[next.Other(toNode.Id)]) is { Toll: true })
                signs.Add(Place(at(b0 + 9), "toll", rot));
        }
    }

    /// <summary>The road that carries straight on beyond a node where only two meet.</summary>
    private Edge? NextAlong(Edge e, Node n)
    {
        if (n.Edges.Count != 2) return null;
        int other = n.Edges[0] == e.Id ? n.Edges[1] : n.Edges[0];
        return Edges[other];
    }
}
