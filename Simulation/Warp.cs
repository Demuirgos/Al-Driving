namespace ElDriving.Sim;

/// <summary>
/// The lie of the land. Roads, traffic, rules and judging all work on the plan, a tidy grid of blocks; the world the learner
/// sees and drives in is that plan bent, so that streets curve and junctions meet at odd angles. This is the one-to-one
/// mapping between the two. The renderer (wwwroot/js/drive/warp.js) must match it exactly.
/// The learner's vehicle moves in the bent world: a bend has to be steered.
/// </summary>
public sealed class Warp
{
    // Three swells: one as long as a city, which turns whole quarters; one that makes the avenues sweep; and a slight, short one.
    // (Radii of 600 m and up, so nothing has to be steered sharply.) The middle one also squeezes and stretches the blocks.
    private const double K1 = 1 / 190.0, K2 = 1 / 85.0, K3 = 1 / 330.0, K4 = 1 / 640.0, Q = 0.9;
    private const double LongAmp = 34, ShortAmp = 4, WideAmp = 70;

    private readonly double _a, _b, _c, _p1, _p2, _p3, _p4, _p5, _p6;

    private Warp() { }

    public Warp(int seed)
    {
        (_a, _b, _c) = (LongAmp, ShortAmp, WideAmp);
        var rng = new Random(unchecked(seed * 7919 + 13));
        double P() => Math.Round(rng.NextDouble() * Math.PI * 2, 4);
        _p1 = P(); _p2 = P(); _p3 = P(); _p4 = P(); _p5 = P(); _p6 = P();
    }

    /// <summary>No bending at all (the 2D map renderer draws the plan itself).</summary>
    public static readonly Warp Flat = new();
    public bool IsFlat => _a == 0;

    /// <summary>The numbers the renderer needs: three amplitudes and six phases.</summary>
    public double[] Parameters => new[] { _a, _b, _c, _p1, _p2, _p3, _p4, _p5, _p6 };

    private Vec2 Shift(Vec2 p) => new(
        _a * Math.Sin(p.Y * K1 + _p1 + Q * Math.Sin(p.X * K3)) + _b * Math.Sin(p.Y * K2 + _p2) + _c * Math.Sin(p.Y * K4 + _p5),
        _a * Math.Sin(p.X * K1 + _p3 + Q * Math.Sin(p.Y * K3)) + _b * Math.Sin(p.X * K2 + _p4) - _c * Math.Sin(p.X * K4 + _p6));

    /// <summary>From the plan to the world.</summary>
    public Vec2 ToWorld(Vec2 p) => p + Shift(p);

    /// <summary>From the world back to the plan.</summary>
    public Vec2 ToPlan(Vec2 w)
    {
        var p = w;
        for (int k = 0; k < 60; k++)
        {
            var q = w - Shift(p);
            bool done = (q - p).LengthSq < 1e-20;
            p = q;
            if (done) break;
        }
        return p;
    }

    /// <summary>The slopes of the mapping at a point of the plan: dX/dx, dX/dy, dY/dx, dY/dy.</summary>
    private (double xx, double xy, double yx, double yy) Slopes(Vec2 p)
    {
        double cx = _a * Math.Cos(p.Y * K1 + _p1 + Q * Math.Sin(p.X * K3)), cy = _a * Math.Cos(p.X * K1 + _p3 + Q * Math.Sin(p.Y * K3));
        return (1 + cx * Q * K3 * Math.Cos(p.X * K3), cx * K1 + _b * K2 * Math.Cos(p.Y * K2 + _p2) + _c * K4 * Math.Cos(p.Y * K4 + _p5),
                cy * K1 + _b * K2 * Math.Cos(p.X * K2 + _p4) - _c * K4 * Math.Cos(p.X * K4 + _p6), 1 + cy * Q * K3 * Math.Cos(p.Y * K3));
    }

    /// <summary>The world heading of something that faces <paramref name="angle"/> on the plan at <paramref name="p"/>.</summary>
    public double AngleToWorld(Vec2 p, double angle)
    {
        var (xx, xy, yx, yy) = Slopes(p);
        double c = Math.Cos(angle), s = Math.Sin(angle);
        return Math.Atan2(yx * c + yy * s, xx * c + xy * s);
    }

    public double AngleToPlan(Vec2 p, double angle)
    {
        var (xx, xy, yx, yy) = Slopes(p);
        double c = Math.Cos(angle), s = Math.Sin(angle);
        return Math.Atan2(xx * s - yx * c, yy * c - xy * s);
    }
}
