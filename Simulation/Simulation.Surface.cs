namespace ElDriving.Sim;

public enum PatchKind { Water = 1, Sand = 2 }

/// <summary>
/// A hollow in the road where water stands, or a spot where sand gathers: an ellipse of half-axes A (along Angle) and B.
/// Base is how much sand lies there whatever the weather (country roads).
/// </summary>
public sealed record RoadPatch(PatchKind Kind, Vec2 Pos, double A, double B, double Angle, double Base);

/// <summary>
/// What lies on the road: puddles that fill in the rain and linger after it, sand drifts left by the chergui (and loose
/// sand on country roads in any weather), and the film of oil and dust that makes the first minutes of rain the most
/// slippery. Patches belong to the place: the same city always has them in the same spots.
/// </summary>
public sealed partial class Simulation
{
    private const double PatchCell = 14;
    private readonly Dictionary<(int, int), RoadPatch?> _patches = new();
    private (int, int) _patchesSentFor = (int.MinValue, 0);

    /// <summary>Sand lying on the road, 0..1: builds up in a sand wind, swept away slowly by traffic and quickly by rain.</summary>
    public double SandCover { get; private set; }
    /// <summary>Oil, rubber and dust on a dry road, 0..1. Harmless until it is wetted; rain washes it off in a few minutes.</summary>
    public double OilFilm { get; private set; } = 1;
    /// <summary>How full the puddles are, 0..1.</summary>
    public double StandingWater => MathUtil.Clamp((Wetness - 0.35) / 0.5, 0, 1);
    /// <summary>Grip lost to the oily film now: worst when the rain has just begun.</summary>
    private double Greasy => 0.14 * OilFilm * Math.Min(1, Wetness * 3);

    private void InitSurface()
    {
        SandCover = Dust > 0.3 ? 0.75 : 0;
        OilFilm = Precip > 0.05 ? 0.35 : 1;
    }

    private void UpdateSurface(double dt)
    {
        if (Dust > 0.2) SandCover += (Math.Min(1, Dust * 1.2) - SandCover) * (1 - Math.Exp(-dt / 50)) * (SandCover < Dust * 1.2 ? 1 : 0);
        else SandCover = Math.Max(0, SandCover - dt / 500);
        if (Precip > 0.05)
        {
            SandCover *= Math.Exp(-dt * Precip / 60);
            OilFilm *= Math.Exp(-dt * Precip / 70);
        }
        else if (Wetness < 0.1) OilFilm = Math.Min(1, OilFilm + dt / 900);
    }

    /// <summary>The patch, if any, whose centre lies in a cell of the world. Only roads have them.</summary>
    private RoadPatch? PatchIn(int cx, int cy)
    {
        if (_patches.TryGetValue((cx, cy), out var known)) return known;
        if (_patches.Count > 6000) _patches.Clear();
        uint h = (uint)(cx * 73856093) ^ (uint)(cy * 19349663) ^ (uint)(Config.Seed * 83492791);
        double Next() { h ^= h << 13; h ^= h >> 17; h ^= h << 5; return h / (double)uint.MaxValue; }
        if (h == 0) h = 1;
        Next(); Next();
        double pick = Next();
        RoadPatch? patch = null;
        if (pick < 0.9)
        {
            var at = new Vec2((cx + Next()) * PatchCell, (cy + Next()) * PatchCell);
            var loc = City.Locate(at);
            if (loc.Surface == Surface.Road && !(loc.NodeId >= 0 && City.Nodes[loc.NodeId].Crossing) && !(loc.EdgeId >= 0 && City.Edges[loc.EdgeId].Tunnel))
            {
                var zone = City.ZoneAt(at);
                var kind = pick < 0.48 ? PatchKind.Water : PatchKind.Sand;
                double angle = loc.EdgeId >= 0 ? City.Edges[loc.EdgeId].Dir.Angle : Next() * Math.PI;
                double size = 0.8 + 0.7 * Next();
                // Loose sand and dust lie about on country and mountain roads even on a calm day.
                double loose = kind == PatchKind.Sand && zone is Zone.Rural or Zone.Mountain && Next() < 0.6 ? 0.35 + 0.3 * Next() : 0;
                if (kind == PatchKind.Water) loose = 0;
                double a = (1.7 + 1.6 * Next()) * size, b = (0.7 + 0.5 * Next()) * size, turn = angle + (Next() - 0.5) * 0.3;
                // Not over the kerb: a patch at the edge lies in the gutter.
                var across = Vec2.FromAngle(turn).Right * (b * 1.5);
                if (City.Locate(at + across).Surface != Surface.Road) at -= across;
                else if (City.Locate(at - across).Surface != Surface.Road) at += across;
                if (City.Locate(at + across).Surface == Surface.Road && City.Locate(at - across).Surface == Surface.Road)
                    patch = new RoadPatch(kind, at, a, b, turn, loose);
            }
        }
        return _patches[(cx, cy)] = patch;
    }

    /// <summary>How deep a patch is now, 0..1.</summary>
    private double Depth(RoadPatch p) => p.Kind == PatchKind.Water ? StandingWater : Math.Max(SandCover, p.Base) * (1 - 0.8 * Wetness);

    /// <summary>Standing water and loose sand at a point, 0..1 each.</summary>
    public (double Water, double Sand) SurfaceAt(Vec2 at)
    {
        int cx = (int)Math.Floor(at.X / PatchCell), cy = (int)Math.Floor(at.Y / PatchCell);
        double water = 0, sand = 0;
        for (int i = cx - 1; i <= cx + 1; i++)
            for (int j = cy - 1; j <= cy + 1; j++)
            {
                if (PatchIn(i, j) is not { } p) continue;
                var d = at - p.Pos; var dir = Vec2.FromAngle(p.Angle);
                double e = Math.Pow(Vec2.Dot(d, dir) / p.A, 2) + Math.Pow(Vec2.Dot(d, dir.Right) / p.B, 2);
                if (e >= 1) continue;
                double depth = Depth(p) * Math.Min(1, (1 - e) * 2.5);
                if (p.Kind == PatchKind.Water) water = Math.Max(water, depth); else sand = Math.Max(sand, depth);
            }
        return (water, sand);
    }

    /// <summary>Grip under each axle and the drag of what the wheels plough through, for this tick.</summary>
    private void ReadSurface(PlayerCar p)
    {
        var prof = p.Profile;
        double half = p.Width * 0.4, kmh = MathUtil.Kmh(Math.Abs(p.U));
        (double, double) Axle(double along)
        {
            var c = p.Pos + p.Heading * along;
            if (prof.TwoWheeler) return SurfaceAt(c);
            // Two wheels: one of them in the puddle is half the trouble.
            var (w1, s1) = SurfaceAt(c + p.Heading.Right * half); var (w2, s2) = SurfaceAt(c - p.Heading.Right * half);
            return ((w1 + w2) / 2, (s1 + s2) / 2);
        }
        double road = GripAt(p.U) * prof.TyreGrip;
        double Grip(double water, double sand)
        {
            // Below the floating speed a puddle is only wet road; above it the tyre climbs onto the water.
            double floating = MathUtil.Clamp((kmh - prof.AquaKmh * 0.72) / 35, 0, 1);
            return Math.Max(0.18, road * (1 - water * (0.06 + 0.6 * floating)) * (1 - sand * Math.Min(0.75, 0.42 / prof.SandGrip)));
        }
        var (wf, sf) = Axle(p.CgToFront); var (wr, sr) = Axle(-p.CgToRear);
        _muF = Grip(wf, sf); _muR = Grip(wr, sr);
        p.Water = Math.Max(wf, wr); p.Sand = Math.Max(sf, sr);
        p.Aquaplaning = (wf > 0.3 && kmh > prof.AquaKmh * 0.72 + 8) || (Precip > 0.55 && Wetness > 0.6 && kmh > prof.AquaKmh + 8);
        double rolling = Math.Min(1, Math.Abs(p.U) / 2);
        _roadDrag = rolling * ((wf + wr) / 2 * Math.Min(1.6, 0.0035 * p.U * p.U) + (sf + sr) / 2 * 0.55);
    }

    /// <summary>The patches around the player for the renderer (kind, x, y, a, b, angle, base), only when they change; null otherwise.</summary>
    private double[]? PatchFrame()
    {
        var key = ((int)Math.Floor(Player.Pos.X / 28), (int)Math.Floor(Player.Pos.Y / 28));
        if (key == _patchesSentFor) return null;
        _patchesSentFor = key;
        int cx = (int)Math.Floor(Player.Pos.X / PatchCell), cy = (int)Math.Floor(Player.Pos.Y / PatchCell);
        var list = new List<double>();
        for (int i = cx - 9; i <= cx + 9; i++)
            for (int j = cy - 9; j <= cy + 9; j++)
                if (PatchIn(i, j) is { } p)
                {
                    list.Add((int)p.Kind); list.Add(Math.Round(p.Pos.X, 2)); list.Add(Math.Round(p.Pos.Y, 2));
                    list.Add(Math.Round(p.A, 2)); list.Add(Math.Round(p.B, 2)); list.Add(Math.Round(p.Angle, 3)); list.Add(Math.Round(p.Base, 2));
                }
        return list.ToArray();
    }
}
