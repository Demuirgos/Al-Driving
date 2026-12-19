namespace ElDriving.Sim;

/// <summary>
/// One stretch of the trip: where it goes and the situations met on the way, in order.
/// </summary>
/// <param name="Town">The situations are staged in the streets of the big city (anywhere about one cruise away);
/// otherwise along <paramref name="Way"/>, one after the other.</param>
/// <param name="Way">Grid nodes (i, j) the stretch passes near, in order.</param>
/// <param name="Cruise">How far the car should drive between two situations here (about two minutes), m.</param>
public sealed record TripLeg(string Id, string Emoji, string Name, bool Town, (int I, int J)[] Way, double Cruise, params string[] Situations);

/// <summary>
/// The trip: the car drives itself across the country, and every couple of minutes meets one of the guided drive's
/// situations (<see cref="Situations.All"/>), every one of them once. Between two situations it cruises along the roads
/// (a free drive on <see cref="Simulation.Autopilot"/>, see Simulation.Trip.cs) to where the next one is staged.
/// The town situations can only be staged in the big city (<c>TownSpots</c>), so the trip leaves it, crosses the
/// motorway, the countryside and the mountains, and comes back to it.
/// </summary>
public static class Trip
{
    public static readonly IReadOnlyList<TripLeg> Legs =
    [
        new("city", "🏙️", "Dar Lbida", true, [(11, 11)], 450,
            "moving-off", "priority-right", "stop-sign", "zebra", "amber-far", "roundabout", "from-left", "turn-pedestrian", "school", "left-turn"),
        new("motorway", "🛣️", "The motorway", false, [(24, 12), (28, 12), (34, 10)], 3200,
            "motorway-join", "motorway-lorry"),
        new("country", "🌾", "The countryside", false, [(40, 8), (39, 11), (38, 14), (37, 17), (36, 20), (36, 23), (36, 26), (36, 29)], 2300,
            "following", "ambulance", "scooter", "being-overtaken", "solid-line", "herd", "level-crossing", "checkpoint", "documents",
            "alcohol", "penalties", "accident", "rain"),
        new("mountain", "⛰️", "The mountain pass", false, [(36, 32), (36, 36), (32, 37), (28, 37)], 1800,
            "bend", "fog", "narrow-down", "narrow-up"),
        new("return", "🏘️", "Back to town", false, [(23, 19)], 2300,
            "town-entry"),
        new("home", "🌆", "Dar Lbida, back in town", true, [(11, 11)], 450,
            "yield-sign", "main-road", "tram", "amber-near", "blocked-exit", "red-runner", "no-entry", "police-stop", "police-go",
            "hidden-zebra", "child", "obstacle-mine", "obstacle-theirs", "phone", "park-corner", "night", "parallel-park")
    ];

    /// <summary>Every situation of the trip, in the order they come.</summary>
    public static IEnumerable<(TripLeg Leg, Situation Situation)> Stops() =>
        Legs.SelectMany(l => l.Situations.Select(id => (l, Situations.Get(id) ?? throw new InvalidOperationException($"No situation {id}"))));

    /// <summary>
    /// Where to look for the place of the <paramref name="k"/>th situation of a leg: in town, somewhere about one cruise
    /// from the car; on the road, the next point along the way.
    /// </summary>
    public static Vec2 NearFor(TripLeg leg, int k, Vec2 from, Random rng)
    {
        if (leg.Town)
        {
            var heart = City.NodePos(leg.Way[0].I, leg.Way[0].J);
            for (int tries = 0; tries < 16; tries++)
            {
                var p = from + Vec2.FromAngle(rng.NextDouble() * 2 * Math.PI) * (leg.Cruise * (0.5 + 0.2 * rng.NextDouble()));
                if (Vec2.Dist(p, heart) < 560) return p;   // still in the city (it spans about 700 m each way from its heart)
            }
            return heart + Vec2.FromAngle(rng.NextDouble() * 2 * Math.PI) * 300;
        }
        double t = leg.Way.Length == 1 ? 1 : (k + 1.0) / leg.Situations.Length * (leg.Way.Length - 1);
        int a = Math.Min((int)Math.Floor(t), leg.Way.Length - 1), b = Math.Min(a + 1, leg.Way.Length - 1);
        var pa = City.NodePos(leg.Way[a].I, leg.Way[a].J);
        return Vec2.Lerp(pa, City.NodePos(leg.Way[b].I, leg.Way[b].J), t - a);
    }

    /// <summary>
    /// A junction to drive by on the way when the next situation is too close for a cruise of about two minutes
    /// (-1: none needed, or none found).
    /// </summary>
    public static int ViaFor(City city, TripLeg leg, Vec2 from, Vec2 to, Random rng)
    {
        double d = Vec2.Dist(from, to), want = leg.Cruise * 0.7;   // roads wind: the drive is longer than the straight line
        if (d >= want) return -1;
        var mid = (from + to) * 0.5;
        var along = d > 1 ? (to - from) * (1 / d) : Vec2.FromAngle(rng.NextDouble() * 2 * Math.PI);
        double side = Math.Sqrt(Math.Max(0, want * want / 4 - d * d / 4)) * (rng.Next(2) == 0 ? 1 : -1);
        var aim = mid + along.Right * side;
        if (leg.Town)
        {
            // Stay in the city.
            var heart = City.NodePos(leg.Way[0].I, leg.Way[0].J);
            if (Vec2.Dist(aim, heart) > 560) aim = mid - along.Right * side;
            if (Vec2.Dist(aim, heart) > 560) aim = heart + (aim - heart).Normalized * 520;
        }
        int ci = (int)Math.Round(aim.X / City.Block), cj = (int)Math.Round(aim.Y / City.Block);
        int best = -1;
        double bestD = double.MaxValue;
        for (int j = cj - 3; j <= cj + 3; j++)
            for (int i = ci - 3; i <= ci + 3; i++)
            {
                var n = city.NodeAt(i, j);
                if (n.Degree < 2 || n.Roundabout || n.Crossing || n.Zone == Zone.Motorway) continue;
                if (leg.Town != (n.Zone == Zone.City)) continue;
                double dn = Vec2.Dist(n.Pos, aim);
                if (dn < bestD) { bestD = dn; best = n.Id; }
            }
        return best;
    }
}
