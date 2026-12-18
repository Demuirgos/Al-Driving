namespace ElDriving.Sim;

/// <summary>One moment of a drill attempt: seconds since the start, where the vehicle was and which way it faced.</summary>
public readonly record struct GhostSample(double T, double X, double Y, double A);

/// <summary>
/// The ghost run: a drill attempt is recorded lightly, and the best one comes back as a translucent vehicle to race
/// against on the same course (same seed).
/// </summary>
public sealed partial class Simulation
{
    private const double GhostStep = 0.2;
    private const int GhostMax = 15000;   // 50 min at 5 Hz
    private readonly List<GhostSample> _ghostRec = new();
    private double _ghostNextAt;
    private int _ghostIdx;

    /// <summary>This attempt, as recorded so far (drills only).</summary>
    public IReadOnlyList<GhostSample> GhostTrace => _ghostRec;

    /// <summary>The attempt to race, if any: set before the first tick.</summary>
    public GhostSample[]? Ghost { get; set; }

    /// <summary>Seconds behind the ghost at this point of the course (negative: ahead of it), or null.</summary>
    public double? GhostDelta { get; private set; }

    private void RecordGhost()
    {
        if (Drill == null || Time < _ghostNextAt || _ghostRec.Count >= GhostMax) return;
        _ghostNextAt = Time + GhostStep;
        _ghostRec.Add(new GhostSample(Math.Round(Time, 2), Math.Round(Player.Pos.X, 2), Math.Round(Player.Pos.Y, 2), Math.Round(Player.Angle, 3)));
        UpdateGhostDelta();
    }

    /// <summary>Where the ghost is now, or null once it has finished (or there is none).</summary>
    private GhostSample? GhostNow()
    {
        var g = Ghost;
        if (g == null || g.Length < 2 || Time > g[^1].T) return null;
        int i = Math.Clamp(Array.FindIndex(g, s => s.T > Time), 1, g.Length - 1);
        var (a, b) = (g[i - 1], g[i]);
        double k = Math.Clamp((Time - a.T) / Math.Max(1e-6, b.T - a.T), 0, 1);
        double da = Math.Atan2(Math.Sin(b.A - a.A), Math.Cos(b.A - a.A));
        return new GhostSample(Time, a.X + (b.X - a.X) * k, a.Y + (b.Y - a.Y) * k, a.A + da * k);
    }

    /// <summary>The ghost's sample nearest the learner, searched forward from the last match (the course may cross itself).</summary>
    private void UpdateGhostDelta()
    {
        var g = Ghost;
        if (g == null || g.Length < 2) { GhostDelta = null; return; }
        int best = -1; double bestD = 30 * 30;
        int lo = Math.Max(0, _ghostIdx - 10), hi = Math.Min(g.Length, _ghostIdx + 150);
        for (int i = lo; i < hi; i++)
        {
            double dx = g[i].X - Player.Pos.X, dy = g[i].Y - Player.Pos.Y, d = dx * dx + dy * dy;
            if (d < bestD) { bestD = d; best = i; }
        }
        if (best < 0) return;
        _ghostIdx = best;
        GhostDelta = Math.Round(Time - g[best].T, 1);
    }

    /// <summary>The ghost as one more row of the vehicle list (flag 64: draw it see-through, never collide).</summary>
    private void AddGhostRow(List<double> buf)
    {
        if (GhostNow() is not { } s) return;
        var p = Player.Profile;
        var kind = p.TwoWheeler ? VehicleKind.Motorcycle
            : Player.Model is CarModel.Truck or CarModel.HeavyTruck ? VehicleKind.Truck
            : Player.Model is CarModel.Minibus or CarModel.CityBus ? VehicleKind.Bus : VehicleKind.Car;
        var pos = new Vec2(s.X, s.Y); var hd = Vec2.FromAngle(s.A);
        double z0 = City.HeightAt(pos - hd * 1.5, hd), z1 = City.HeightAt(pos + hd * 1.5, hd);
        buf.Add(s.X); buf.Add(s.Y); buf.Add(s.A);
        buf.Add((int)kind); buf.Add(0); buf.Add(Player.Length); buf.Add(Player.Width); buf.Add(64 | (Player.Lights ? 32 : 0));
        buf.Add(GhostId); buf.Add(0);
        buf.Add((z0 + z1) / 2); buf.Add(Math.Atan((z1 - z0) / 3));
        buf.Add(0); buf.Add(0);
        buf.Add(kind == VehicleKind.Car && (int)Player.Model < 4 ? (int)Player.Model : 0);
    }

    /// <summary>The id the renderer knows the ghost by.</summary>
    public const int GhostId = 999_999;
}
