namespace ElDriving.Sim;

/// <summary>
/// Erratic drivers (drunk, on the phone, in a rage): now and then they weave across their lane, brake for
/// nothing, surge forward or swerve. Sometimes they hit someone: both cars stop, hazards on, and the others
/// have to get round the wreck.
/// </summary>
public sealed partial class Simulation
{
    private double _lastCrash = -999;

    /// <summary>Starts and runs an erratic episode; returns the (possibly changed) target speed.</summary>
    private double UpdateErratic(Vehicle v, double dt, double target, double distBox)
    {
        if (v.Erratic != ErraticMode.None)
        {
            v.ErraticTimer -= dt;
            if (v.ErraticTimer <= 0)
            {
                v.Erratic = ErraticMode.None;
                v.NextErraticAt = Time + 4 + _rng.NextDouble() * 12;
            }
        }
        else if (Time > v.NextErraticAt && v.Speed > 5 && distBox > 22 && v.Bypass == null && double.IsNaN(v.PulloverS))
        {
            double r = _rng.NextDouble();
            v.Erratic = r < 0.4 ? ErraticMode.Weave : r < 0.65 ? ErraticMode.PhantomBrake : r < 0.85 ? ErraticMode.Surge : ErraticMode.Swerve;
            v.ErraticTimer = v.Erratic switch { ErraticMode.Weave => 4 + _rng.NextDouble() * 4, ErraticMode.PhantomBrake => 1.2 + _rng.NextDouble(), ErraticMode.Swerve => 0.9 + _rng.NextDouble() * 0.6, _ => 3 + _rng.NextDouble() * 3 };
            v.ErraticSide = _rng.Next(2) == 0 ? -1 : 1;
            if (Vec2.Dist(v.Pos, Player.Pos) < 45) NoteMistake(v, MistakeKind.Erratic, -1);
        }
        return v.Erratic switch
        {
            ErraticMode.PhantomBrake => Math.Min(target, v.Speed * 0.3),
            ErraticMode.Surge => target * 1.35,
            _ => target
        };
    }

    /// <summary>The lateral drift an erratic episode asks for (NaN when none).</summary>
    private static double ErraticWander(Vehicle v) => v.Erratic switch
    {
        ErraticMode.Weave => 0.85 * Math.Sin(v.WanderPhase * 3.1) + 0.2 * v.ErraticSide,
        ErraticMode.Swerve => 1.05 * v.ErraticSide,
        _ => double.NaN
    };

    /// <summary>An erratic driver whose body overlaps another vehicle at speed has crashed into it.</summary>
    private void CheckAiCrashes()
    {
        if (Time - _lastCrash < 60) return;
        foreach (var v in Vehicles)
        {
            if (v.Erratic == ErraticMode.None || v.Done || v.StruckTimer > 0) continue;
            foreach (var o in Vehicles)
            {
                if (ReferenceEquals(o, v) || o.Done || Vec2.Dist(o.Pos, v.Pos) > (v.Length + o.Length) / 2 + 1) continue;
                var c = BoxContact(v.Pos, v.Heading, v.Length * 0.92, v.Width * 0.92, o.Pos, o.Heading, o.Length * 0.92, o.Width * 0.92);
                if (c == null || c.Value.depth < 0.2 || Apart(v, o)) continue;
                double rel = (v.Heading * v.Speed - o.Heading * o.Speed).Length + Math.Abs(v.LatVel);
                if (rel < 1.5) continue;
                Crash(v, o, c.Value.point, rel);
                return;
            }
        }
    }

    private void Crash(Vehicle a, Vehicle b, Vec2 pt, double rel)
    {
        _lastCrash = Time;
        foreach (var (v, other) in new[] { (a, b), (b, a) })
        {
            if (v.Kind == VehicleKind.Parked) continue;
            v.Damage.Hit(Vec2.Dot(pt - v.Pos, v.Heading), Vec2.Dot(pt - v.Pos, v.Heading.Right), rel * 1.4, v.Length, v.Width, Time);
            v.StruckTimer = 70 + _rng.NextDouble() * 60;
            v.Speed *= 0.3;
            v.Erratic = ErraticMode.None;
            // Knocked askew by the impact.
            v.KnockYaw = (Vec2.Cross(v.Heading, pt - v.Pos) > 0 ? -1 : 1) * (0.15 + _rng.NextDouble() * 0.35);
        }
        if (Vec2.Dist(pt, Player.Pos) < 120) NoteMistake(a, MistakeKind.Crash, -1);
    }
}
