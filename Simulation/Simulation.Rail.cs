namespace ElDriving.Sim;

/// <summary>
/// A railway line or a tram track across the road, for the guided drive: a straight piece of line, the warning lights and
/// half-barriers of a level crossing, and one train or tram running along it.
/// </summary>
public sealed class Track : IRoadUser
{
    /// <summary>A tram track in the street (no barriers, a tram); otherwise a railway with a level crossing.</summary>
    public bool Tram;
    /// <summary>Where the line crosses our road, and the direction of the rails.</summary>
    public Vec2 At, Dir;
    /// <summary>The line is drawn this far each side of <see cref="At"/>, m.</summary>
    public double Half = 140;
    /// <summary>The train's centre along <see cref="Dir"/> from <see cref="At"/> (NaN: no train), its speed along Dir (signed).</summary>
    public double TrainS = double.NaN, TrainSpeed;
    public double TrainLength = 62;
    /// <summary>The red lights of the crossing flash.</summary>
    public bool Flashing;
    /// <summary>0 barriers up, 1 down.</summary>
    public double Barrier;
    /// <summary>The road crosses the line over this width, each side of the rails, m.</summary>
    public double Margin => Tram ? 1.6 : 2.5;

    private double _flashFor, _clearFor;

    public bool HasTrain => !double.IsNaN(TrainS);
    /// <summary>Some of the train is on the stretch of line that is drawn (it is still out of sight before that).</summary>
    public bool OnLine => HasTrain && Math.Abs(TrainS) - TrainLength / 2 < Half + 10;
    /// <summary>The speed a tram keeps when nothing is in its way, m/s.</summary>
    public double Cruise;
    /// <summary>A train is on its way or on the crossing: the lights flash or the barriers are not yet up.</summary>
    public bool Busy => Flashing || Barrier > 0.02;

    public Vec2 Pos => HasTrain ? At + Dir * TrainS : At;
    public Vec2 Heading => TrainSpeed >= 0 ? Dir : -Dir;
    public double Speed => HasTrain ? Math.Abs(TrainSpeed) : 0;
    public double Length => TrainLength;
    public double Width => Tram ? 2.65 : 3.1;

    /// <summary>The train starts <paramref name="away"/> metres from the crossing and comes towards it at this speed (m/s).</summary>
    public void Send(double away, double speed, bool fromPlus)
    {
        TrainS = fromPlus ? away : -away;
        TrainSpeed = fromPlus ? -speed : speed;
        if (!Tram) { Flashing = true; _flashFor = 0; _clearFor = 0; }
    }

    /// <summary>Seconds before the front of the train reaches the road (infinity: none coming).</summary>
    public double ArrivesIn
    {
        get
        {
            if (!HasTrain || TrainSpeed == 0) return double.PositiveInfinity;
            double front = TrainS + Math.Sign(TrainSpeed) * TrainLength / 2;
            double to = -front * Math.Sign(TrainSpeed);   // distance still to go to the road
            return to < -TrainLength - Width ? double.PositiveInfinity : Math.Max(0, (to - 4) / Math.Abs(TrainSpeed));
        }
    }

    /// <summary>The rear of the train has cleared the road.</summary>
    public bool Gone => !HasTrain || (TrainS * Math.Sign(TrainSpeed) > TrainLength / 2 + 6);

    public void Step(double dt)
    {
        if (HasTrain)
        {
            TrainS += TrainSpeed * dt;
            if (TrainS * Math.Sign(TrainSpeed) > Half + TrainLength) TrainS = double.NaN;   // gone past the end of the line
        }
        if (Tram) return;
        if (Flashing)
        {
            _flashFor += dt;
            // The barriers come down a couple of seconds after the lights start.
            if (_flashFor > 2) Barrier = Math.Min(1, Barrier + dt / 3.5);
            if (Gone)
            {
                _clearFor += dt;
                if (_clearFor > 1.5) Flashing = false;
            }
        }
        else Barrier = Math.Max(0, Barrier - dt / 3);
    }

    /// <summary>For the renderers: tram, x, y, angle of the rails, half length, train centre (1e9: none), train length, flashing, barrier, direction of travel.</summary>
    public double[] Frame() =>
    [
        Tram ? 1 : 0, Math.Round(At.X, 2), Math.Round(At.Y, 2), Math.Round(Dir.Angle, 4), Half,
        OnLine ? Math.Round(TrainS, 2) : 1e9, TrainLength, Flashing ? 1 : 0, Math.Round(Barrier, 3), TrainSpeed < 0 ? -1 : 1
    ];
}
