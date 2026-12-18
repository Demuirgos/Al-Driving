namespace ElDriving.Sim;

public enum CourseKind { Town, Country, Mountain, Motorway }

/// <summary>
/// A small closed road layout for a practice drill: a few streets on the 72 m lattice and nothing else, so there is
/// nowhere to wander off to. Anything off its roads is solid ground, as everywhere in the world.
/// </summary>
public sealed class Course
{
    public required CourseKind Kind { get; init; }
    /// <summary>The lap: grid nodes in driving order, neighbours one block apart; the last one leads back to the first.</summary>
    public required (int i, int j)[] Lap { get; init; }
    public Dictionary<(int i, int j, int dir), City.Cat> Roads { get; } = new();
    public Dictionary<(int i, int j), (NodeControl control, bool majorHorizontal)> Controls { get; } = new();
    public HashSet<(int i, int j)> Rings { get; } = new();
    public HashSet<(int i, int j, int dir)> Crosswalks { get; } = new();
    public HashSet<(int i, int j, int dir)> Narrows { get; } = new();
    /// <summary>The block that holds the car park, if the drill needs one.</summary>
    public (int ci, int cj)? Lot { get; init; }
    /// <summary>Most other vehicles on the course at once (it would jam with the city's traffic).</summary>
    public int MaxVehicles { get; init; } = 3;
    public int MaxWalkers { get; init; } = 10;
    /// <summary>A town course on a hillside: metres of climb per block going north (towards lower j).</summary>
    public double Slope { get; init; }

    public int I0 { get; private set; } = int.MaxValue;
    public int J0 { get; private set; } = int.MaxValue;
    public int I1 { get; private set; } = int.MinValue;
    public int J1 { get; private set; } = int.MinValue;

    public bool Urban => Kind == CourseKind.Town;

    /// <summary>A straight road from one grid node to another, block by block.</summary>
    private Course Road(int i0, int j0, int i1, int j1, City.Cat cat)
    {
        for (int i = i0; i < i1; i++) Roads[(i, j0, 0)] = cat;
        for (int j = j0; j < j1; j++) Roads[(i0, j, 1)] = cat;
        I0 = Math.Min(I0, i0); J0 = Math.Min(J0, j0); I1 = Math.Max(I1, i1); J1 = Math.Max(J1, j1);
        return this;
    }

    private Course Box(int i0, int j0, int i1, int j1, City.Cat cat)
        => Road(i0, j0, i1, j0, cat).Road(i0, j1, i1, j1, cat).Road(i0, j0, i0, j1, cat).Road(i1, j0, i1, j1, cat);

    // ------------------------------------------------------------------ the layouts

    /// <summary>The nodes round a rectangle, clockwise on the map from its top left corner.</summary>
    private static (int, int)[] Around(int i0, int j0, int i1, int j1)
    {
        var l = new List<(int, int)>();
        for (int i = i0; i < i1; i++) l.Add((i, j0));
        for (int j = j0; j < j1; j++) l.Add((i1, j));
        for (int i = i1; i > i0; i--) l.Add((i, j1));
        for (int j = j1; j > j0; j--) l.Add((i0, j));
        return l.ToArray();
    }

    public static Course For(Drill d, bool reversed) => d.Id switch
    {
        "priority-right" => Quarter((NodeControl.Uncontrolled, NodeControl.Uncontrolled, NodeControl.Uncontrolled), NodeControl.Uncontrolled),
        "stop-yield" => Quarter((NodeControl.Stop, NodeControl.Yield, NodeControl.Stop), NodeControl.Yield),
        "observation" => Quarter((NodeControl.Yield, NodeControl.Stop, NodeControl.Uncontrolled), NodeControl.Yield),
        "traffic-lights" => Quarter((NodeControl.Light, NodeControl.Light, NodeControl.Light), NodeControl.Yield),
        "roundabout" => TwoRings(),
        "park-bay" => Quarter((NodeControl.Yield, NodeControl.Yield, NodeControl.Yield), NodeControl.Yield, lot: (3, 3)),
        "park-parallel" => Quarter((NodeControl.Yield, NodeControl.Yield, NodeControl.Yield), NodeControl.Yield),
        "hill-start" => Quarter((NodeControl.Stop, NodeControl.Stop, NodeControl.Stop), NodeControl.Stop, slope: 5),
        "reverse-corner" => Quarter((NodeControl.Yield, NodeControl.Yield, NodeControl.Uncontrolled), NodeControl.Yield),
        "breakdown" => Loop(CourseKind.Country, 2, 2, 8, 4, City.Cat.RuralMain, reversed),
        "motorway" => Motorway(),
        "country" => Loop(CourseKind.Country, 2, 2, 8, 4, City.Cat.RuralMain, reversed),
        "mountain" => MountainLoop(reversed),
        _ => TownLoop(reversed, zebras: d.Scenarios.Contains(ScenarioType.Pedestrian))
    };

    /// <summary>
    /// Two blocks by two. The lap is a figure of eight through the middle: it comes out of the centre towards the
    /// north and the east junctions, crosses the centre both ways and keeps to the through road at the other two.
    /// </summary>
    private static Course Quarter((NodeControl north, NodeControl east, NodeControl centre) c, NodeControl others, (int, int)? lot = null, double slope = 0)
    {
        var q = new Course
        {
            Kind = CourseKind.Town, Lot = lot, Slope = slope,
            Lap = new[] { (3, 3), (4, 3), (4, 4), (3, 4), (3, 3), (3, 2), (2, 2), (2, 3) }
        };
        q.Box(2, 2, 4, 4, City.Cat.Street).Road(2, 3, 4, 3, City.Cat.Street).Road(3, 2, 3, 4, City.Cat.Street);
        q.Controls[(3, 2)] = (c.north, true);
        q.Controls[(4, 3)] = (c.east, false);
        q.Controls[(3, 3)] = (c.centre, true);
        q.Controls[(2, 3)] = (others, false);
        q.Controls[(3, 4)] = (others, true);
        return q;
    }

    private static Course TwoRings()
    {
        var q = new Course
        {
            Kind = CourseKind.Town, MaxVehicles = 4,
            Lap = new[] { (3, 3), (4, 3), (5, 3), (5, 4), (4, 4), (4, 3), (4, 2), (3, 2), (3, 3), (3, 4), (2, 4), (2, 3) }
        };
        q.Box(2, 2, 5, 4, City.Cat.Street).Road(2, 3, 5, 3, City.Cat.Street).Road(3, 2, 3, 4, City.Cat.Street).Road(4, 2, 4, 4, City.Cat.Street);
        q.Rings.Add((3, 3)); q.Rings.Add((4, 3));
        foreach (int i in new[] { 3, 4 }) foreach (int j in new[] { 2, 4 }) q.Controls[(i, j)] = (NodeControl.Yield, true);
        foreach (int i in new[] { 2, 5 }) q.Controls[(i, 3)] = (NodeControl.Yield, false);
        return q;
    }

    /// <summary>A loop of town streets without junctions: three blocks by two.</summary>
    private static Course TownLoop(bool reversed, bool zebras)
    {
        var q = Loop(CourseKind.Town, 2, 2, 5, 4, City.Cat.Street, reversed);
        if (zebras)
            foreach (var k in new[] { (3, 2, 0), (5, 2, 1), (4, 4, 0), (2, 4, 0), (2, 2, 1) }) q.Crosswalks.Add(k);
        return q;
    }

    private static Course Loop(CourseKind kind, int i0, int j0, int i1, int j1, City.Cat cat, bool reversed)
    {
        var lap = Around(i0, j0, i1, j1);
        if (reversed) Array.Reverse(lap);
        var q = new Course { Kind = kind, Lap = lap, MaxVehicles = kind == CourseKind.Town ? 3 : 2 };
        return q.Box(i0, j0, i1, j1, cat);
    }

    /// <summary>One loop of mountain road that climbs eastwards, with a single-lane section on each long side.</summary>
    private static Course MountainLoop(bool reversed)
    {
        var q = Loop(CourseKind.Mountain, 2, 2, 7, 4, City.Cat.Mountain, reversed);
        q.Narrows.Add((4, 2, 0)); q.Narrows.Add((4, 4, 0));
        return q;
    }

    /// <summary>Just under a kilometre of motorway with a slip road at each end, and a country road back.</summary>
    private static Course Motorway()
    {
        var lap = Around(2, 2, 18, 4);
        var q = new Course { Kind = CourseKind.Motorway, MaxVehicles = 12, Lap = lap };
        q.Box(2, 2, 18, 4, City.Cat.RuralMain);
        q.Road(3, 2, 17, 2, City.Cat.Motorway);
        q.Roads[(3, 2, 0)] = City.Cat.Slip; q.Roads[(16, 2, 0)] = City.Cat.Slip;
        return q;
    }
}

public sealed partial class City
{
    /// <summary>When set, the world is this closed course and no other road exists.</summary>
    public Course? Course { get; }

    public City(int seed, Course course) : this(seed) => Course = course;

    private Zone CourseZone(int i, int j) => Course!.Kind switch
    {
        CourseKind.Town => UrbanAt(i, j) != Settlement.None ? Zone.City : Zone.Rural,
        CourseKind.Mountain => Zone.Mountain,
        CourseKind.Motorway => j == Course.J0 && i > Course.I0 + 1 && i < Course.I1 - 1 ? Zone.Motorway : Zone.Rural,
        _ => Zone.Rural
    };

    private Zone CourseCellZone(int i, int j)
    {
        if (Course!.Urban) return IsUrban(i, j) && IsUrban(i + 1, j + 1) ? Zone.City : Zone.Rural;
        var z = CourseZone(i, j);
        return z == Zone.Rural && CourseZone(i, j + 1) == Zone.Motorway ? Zone.Motorway : z;
    }

    /// <summary>The town drills stand among buildings: the blocks round the course are built up too, but have no streets.</summary>
    private Settlement CourseUrbanAt(int i, int j)
        => Course!.Urban && i >= Course.I0 - 1 && i <= Course.I1 + 1 && j >= Course.J0 - 1 && j <= Course.J1 + 1 ? Settlement.Town : Settlement.None;

    /// <summary>Level roads (with hills about in the country), except the mountain road: a steady climb along the loop, with the massif rising round it.</summary>
    private double CourseZ(int i, int j)
    {
        var c = Course!;
        if (c.Kind == CourseKind.Town) return 5 + c.Slope * (c.J1 + 1 - MathUtil.Clamp(j, c.J0 - 1, c.J1 + 1));
        double slope = 2.8 * (MathUtil.Clamp(i, c.I0 - 1, c.I1 + 1) - c.I0);
        int away = Math.Max(Math.Max(c.I0 - 1 - i, i - c.I1 - 1), Math.Max(c.J0 - 1 - j, j - c.J1 - 1));
        if (c.Kind != CourseKind.Mountain)
            return away < 0 ? 5 : Math.Round(5 + 5 * Math.Min(away + 1, 4) * Math.Max(-0.3, Noise(i / 3.0, j / 3.0, 62) + 0.15), 1);
        double rise = away <= 0 ? 0 : 9 * Math.Min(away, 5) * (0.7 + 0.3 * Noise(i / 3.0, j / 3.0, 62));
        return Math.Round(20 + slope + rise, 1);
    }

    private void ApplyCourse(Node n)
    {
        var key = (n.I, n.J);
        n.Roundabout = Course!.Rings.Contains(key);
        if (Course.Controls.TryGetValue(key, out var c)) { n.Control = c.control; n.MajorHorizontal = c.majorHorizontal; }
        if (n.Roundabout) { n.Box = RingOut; n.Control = NodeControl.Yield; }
    }

    private void ApplyCourse(Edge e, int i, int j, int dir)
    {
        e.School = false;
        e.SpeedLimit = e.Zone == Zone.City ? 60 : e.SpeedLimit;
        e.CrosswalkS = Course!.Crosswalks.Contains((i, j, dir)) ? e.Length / 2 : double.NaN;
        if (!Course.Narrows.Contains((i, j, dir))) return;
        e.Narrow0 = e.Length / 2 - 11; e.Narrow1 = e.Length / 2 + 11;
        e.PriorityFrom = ZAt(i, j) < ZAt(i + (dir == 0 ? 1 : 0), j + (dir == 1 ? 1 : 0)) ? e.A : e.B;
    }
}
