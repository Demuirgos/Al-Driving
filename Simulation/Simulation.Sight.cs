namespace ElDriving.Sim;

/// <summary>
/// Art. 11, 12: a speed that lets you stop within the distance you can see. Fog, rain and sand are judged in
/// Simulation.Weather.cs; here, the two other things that shorten the view: the dark beyond the street lights, where the
/// headlights reach only so far, and the brow of a hill, which hides whatever is behind it.
/// </summary>
public sealed partial class Simulation
{
    private double _nightSightTime, _crestTime, _sightAt = -1;
    /// <summary>How far the road can be seen over the hill ahead, m (∞: nothing hides it before the next junction).</summary>
    public double CrestSight { get; private set; } = double.PositiveInfinity;

    /// <summary>How far dipped headlights, main beam or no lights let the driver see on an unlit road, m.</summary>
    private double HeadlightReach => !Player.Lights ? 25 : Player.MainBeam ? 150 : 75;

    /// <summary>The highest speed (m/s) from which the car can stop within <paramref name="sight"/> metres.</summary>
    private double SpeedToStopWithin(double sight)
    {
        double a = 1 / (2 * 7.5 * GripAt(Math.Abs(Player.U)));
        return (-1 + Math.Sqrt(1 + 4 * a * Math.Max(0, sight))) / (2 * a);
    }

    private void JudgeSight(double dt, double speed)
    {
        if (Nav.Edge < 0 || Nav.InNode >= 0 || Finished)
        {
            _nightSightTime = Math.Max(0, _nightSightTime - dt);
            _crestTime = Math.Max(0, _crestTime - dt);
            return;
        }
        var e = City.Edges[Nav.Edge];
        double kmh = MathUtil.Kmh(speed), stop = StoppingDistance(speed);

        // Beyond the street lights: the headlights are all there is.
        if (Darkness >= 0.5 && e.Zone is not (Zone.City or Zone.Motorway) && speed > 8)
        {
            double reach = HeadlightReach;
            if (stop > reach * 1.1) _nightSightTime += dt; else _nightSightTime = Math.Max(0, _nightSightTime - dt);
            if (_nightSightTime > 4)
            {
                _nightSightTime = -20;
                Fault("night-speed", Severity.Minor, $"Too fast for your headlights ({kmh:0} km/h)",
                    $"On an unlit road your {(Player.MainBeam ? "main beam" : Player.Lights ? "dipped headlights" : "missing headlights")} show about {reach:0} m, " +
                    $"but at {kmh:0} km/h you need about {stop:0} m to stop. Slow down, or use the main beam when nobody is coming towards you.",
                    "weather", 30);
            }
        }
        else _nightSightTime = Math.Max(0, _nightSightTime - dt);

        // The brow of a hill.
        if (Time - _sightAt > 0.25) { _sightAt = Time; CrestSight = MeasureCrestSight(e); }
        if (e.Zone != Zone.City && speed > 8 && CrestSight < 250 && stop > CrestSight * 1.15) _crestTime += dt;
        else _crestTime = Math.Max(0, _crestTime - dt);
        if (_crestTime > 2.5)
        {
            _crestTime = -20;
            Fault("crest-speed", Severity.Minor, $"Too fast over the brow of the hill ({kmh:0} km/h)",
                $"Over the crest you could see only about {CrestSight:0} m of road, but you needed about {stop:0} m to stop. " +
                "Ease off before the top: a stopped car, a herd or a tractor may be just behind it.", "speed", 30);
        }
    }

    /// <summary>
    /// The distance at which the road ahead (to the next junction) disappears behind its own rise, seen from the driver's
    /// eyes, for something a metre high. The roads are straight on the plan between junctions, so the plan is followed.
    /// </summary>
    private double MeasureCrestSight(Edge e)
    {
        const double step = 5, objectHeight = 1.0;
        double eye = Player.Profile.Heavy ? 2.4 : Player.Profile.TwoWheeler ? 1.4 : 1.2;
        double ahead = Math.Min(250, Nav.DistToBox + City.Nodes[Nav.Toward].Box);
        int n = (int)(ahead / step);
        if (n < 3) return double.PositiveInfinity;
        var dir = Nav.TravelDir;
        double z0 = City.HeightAt(Player.Pos, dir) + eye;
        Span<double> z = stackalloc double[n + 1];
        for (int i = 1; i <= n; i++) z[i] = City.HeightAt(Player.Pos + dir * (i * step), dir);
        for (int j = 2; j <= n; j++)
        {
            double target = z[j] + objectHeight;
            for (int i = 1; i < j; i++)
                if (z[i] > z0 + (target - z0) * i / j + 0.05) return (j - 1) * step;
        }
        return double.PositiveInfinity;
    }

    /// <summary>The autopilot keeps to a speed it can stop from within what it sees, as the examiner asks.</summary>
    private double SightSpeedCap()
    {
        double cap = double.PositiveInfinity;
        if (Nav.Edge >= 0 && City.Edges[Nav.Edge].Zone != Zone.City && CrestSight < 250) cap = SpeedToStopWithin(CrestSight * 1.05);
        if (Nav.Edge >= 0 && Darkness >= 0.5 && City.Edges[Nav.Edge].Zone is not (Zone.City or Zone.Motorway))
            cap = Math.Min(cap, SpeedToStopWithin(HeadlightReach * 1.05));
        return cap;
    }
}
