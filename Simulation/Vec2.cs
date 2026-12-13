namespace ElDriving.Sim;

public readonly record struct Vec2(double X, double Y)
{
    public static readonly Vec2 Zero = new(0, 0);

    public static Vec2 operator +(Vec2 a, Vec2 b) => new(a.X + b.X, a.Y + b.Y);
    public static Vec2 operator -(Vec2 a, Vec2 b) => new(a.X - b.X, a.Y - b.Y);
    public static Vec2 operator -(Vec2 a) => new(-a.X, -a.Y);
    public static Vec2 operator *(Vec2 a, double s) => new(a.X * s, a.Y * s);
    public static Vec2 operator *(double s, Vec2 a) => new(a.X * s, a.Y * s);

    public double Length => Math.Sqrt(X * X + Y * Y);
    public double LengthSq => X * X + Y * Y;
    public Vec2 Normalized => Length < 1e-9 ? Zero : this * (1.0 / Length);

    /// <summary>Right-hand normal in screen coordinates (y points down).</summary>
    public Vec2 Right => new(-Y, X);

    public static double Dot(Vec2 a, Vec2 b) => a.X * b.X + a.Y * b.Y;
    /// <summary>Positive when b is clockwise (a right turn on screen) from a.</summary>
    public static double Cross(Vec2 a, Vec2 b) => a.X * b.Y - a.Y * b.X;
    public static double Dist(Vec2 a, Vec2 b) => (a - b).Length;
    public static Vec2 FromAngle(double a) => new(Math.Cos(a), Math.Sin(a));
    public double Angle => Math.Atan2(Y, X);
    public static Vec2 Lerp(Vec2 a, Vec2 b, double t) => a + (b - a) * t;

    public bool SameDir(Vec2 other) => Dot(this, other) > 0.95;
}

public static class MathUtil
{
    public static double Clamp(double v, double lo, double hi) => v < lo ? lo : v > hi ? hi : v;

    public static double WrapAngle(double a)
    {
        while (a > Math.PI) a -= 2 * Math.PI;
        while (a < -Math.PI) a += 2 * Math.PI;
        return a;
    }

    public static double Kmh(double ms) => ms * 3.6;
    public static double Ms(double kmh) => kmh / 3.6;
}
