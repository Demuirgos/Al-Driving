namespace ElDriving.Sim;

/// <summary>
/// Railways and trams in the open world (outside the guided drive, which stages its own): now and then a country road
/// crosses a railway at a level crossing with half-barriers, and some boulevards of the big cities carry a tram line
/// down their central reservation. Both are decided from the seed, edge by edge, so the renderer and the simulation agree.
/// </summary>
public sealed partial class City
{
    /// <summary>The rails of a level crossing run this far each side of the road.</summary>
    public const double CrossingHalf = 130;

    private readonly Dictionary<int, bool> _levelCrossing = new(), _tramLine = new();

    /// <summary>A railway crosses the middle of this country road, at right angles.</summary>
    public bool LevelCrossing(Edge e)
    {
        if (_levelCrossing.TryGetValue(e.Id, out bool yes)) return yes;
        yes = e is { Zone: Zone.Rural, Slip: false, SpeedLimit: >= 80, OneWay: 0, Lanes: 1, Structure: Structure.None, Median: 0 } && !e.HasNarrow
              && R(e.Id, 7, 4242) < 0.05 && Plain(Nodes[e.A]) && Plain(Nodes[e.B]);
        if (yes)
        {
            // No other road across the line, and no crossing on the roads just before or after.
            var (i, j) = NodeIJ(e.A);
            for (int k = -2; k <= 2 && yes; k++)
                if (k != 0) yes = e.Horizontal ? !EdgeExists(i, j + k, 0) : !EdgeExists(i + k, j, 1);
        }
        _levelCrossing[e.Id] = yes;
        return yes;

        static bool Plain(Node n) => n is { Roundabout: false, Bend: false, Crossing: false, Zone: Zone.Rural } && n.Edges.Count == 2;
    }

    /// <summary>A tram runs down the central reservation of this boulevard.</summary>
    public bool TramLine(Edge e)
    {
        if (_tramLine.TryGetValue(e.Id, out bool yes)) return yes;
        var (i, j) = NodeIJ(e.A);
        yes = e is { Boulevard: true, Structure: Structure.None, OneWay: 0 } && e.Median >= BoulevardMedian
              && Nodes[e.A] is { Roundabout: false, Settlement: Settlement.Big } && Nodes[e.B] is { Roundabout: false, Settlement: Settlement.Big }
              && R(e.Horizontal ? j : i, e.Horizontal ? 0 : 1, 5151) < 0.3;   // the same test as in BuildEdge's bus lanes
        _tramLine[e.Id] = yes;
        return yes;
    }

    /// <summary>The straight run of tram-line edges through this one: its first and last nodes (at most 12 edges each way).</summary>
    public (int from, int to) TramRun(Edge e)
    {
        var (i, j) = NodeIJ(e.A);
        int di = e.Horizontal ? 1 : 0, dj = e.Horizontal ? 0 : 1, dir = e.Horizontal ? 0 : 1;
        int back = 0, ahead = 1;
        while (back > -12 && EdgeExists(i + (back - 1) * di, j + (back - 1) * dj, dir) && TramLine(Edges[EdgeIdOf(i + (back - 1) * di, j + (back - 1) * dj, dir)])) back--;
        while (ahead < 13 && EdgeExists(i + ahead * di, j + ahead * dj, dir) && TramLine(Edges[EdgeIdOf(i + ahead * di, j + ahead * dj, dir)])) ahead++;
        return (NodeId(i + back * di, j + back * dj), NodeId(i + ahead * di, j + ahead * dj));
    }

    /// <summary>For the renderer: 1 a level crossing, 2 a tram line, 0 neither.</summary>
    public int RailKind(Edge e) => LevelCrossing(e) ? 1 : TramLine(e) ? 2 : 0;
}
