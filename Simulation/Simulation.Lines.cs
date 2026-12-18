namespace ElDriving.Sim;

/// <summary>
/// Railways and trams on ordinary drives (see City.Rail.cs for where they are): the line nearest the driver runs its
/// trains, other traffic waits for them, and the examiner watches how the learner crosses.
/// </summary>
public sealed partial class Simulation
{
    /// <summary>The line nearest the driver, outside the guided drive (which stages its own <see cref="Rail"/>).</summary>
    private Track? _line;
    private int _lineKey = -1;
    private double _lineScanAt, _nextTrainAt, _railStill;
    private bool _onRails, _enteredBusy, _waitedForRail, _tramBrakedForUs;

    /// <summary>The railway or tram line the renderers draw.</summary>
    public Track? ShownRail => Rail ?? _line;

    /// <summary>Waiting for a train or a tram is not stopping for nothing.</summary>
    private bool RailHolds => ShownRail is { } r && (r.Busy || r.Tram && r.HasTrain && Vec2.Dist(r.Pos, Player.Pos) < 120);

    private bool LinesAbout => Drill == null && Situation == null;

    private const double TrainSpeed = 27, TramSpeed = 11;

    private void UpdateLines(double dt)
    {
        if (!LinesAbout) return;
        if (Time >= _lineScanAt) { _lineScanAt = Time + 1; FindLine(); }
        var r = _line;
        if (r == null) return;
        if (!r.HasTrain && !r.Busy && Time >= _nextTrainAt)
        {
            bool fromPlus = _rng.Next(2) == 0;
            if (r.Tram) { r.Send(r.Half + r.TrainLength / 2 + 2, TramSpeed, fromPlus); _nextTrainAt = Time + 35 + _rng.NextDouble() * 40; }
            else { r.Send(r.Half + 260, TrainSpeed, fromPlus); _nextTrainAt = Time + 50 + _rng.NextDouble() * 70; }
        }
        if (r.Tram && r.HasTrain) DriveTram(r, dt);
        r.Step(dt);
        JudgeLine(r, dt);
    }

    /// <summary>Picks up the level crossing or tram line nearest the driver, and drops one left far behind.</summary>
    private void FindLine()
    {
        if (_line != null && LineDistance(_line, Player.Pos) < 320) return;
        Edge? best = null; double bd = 450;
        foreach (var e in NearEdges())
        {
            int kind = City.RailKind(e);
            if (kind == 0) continue;
            double d = Vec2.Dist((City.Nodes[e.A].Pos + City.Nodes[e.B].Pos) * 0.5, Player.Pos);
            if (d < bd) { bd = d; best = e; }
        }
        if (best == null) { _line = null; _lineKey = -1; return; }
        int key = City.LevelCrossing(best) ? best.Id : City.TramRun(best).from;
        if (key == _lineKey && _line != null) return;
        _lineKey = key;
        if (City.LevelCrossing(best))
        {
            var mid = (City.Nodes[best.A].Pos + City.Nodes[best.B].Pos) * 0.5;
            _line = new Track { At = mid, Dir = best.Dir.Right, Half = City.CrossingHalf, TrainLength = 62 };
            // Often a train is on its way as the learner comes up to the crossing.
            _nextTrainAt = Time + (_rng.NextDouble() < 0.65 ? 4 + _rng.NextDouble() * 16 : 40 + _rng.NextDouble() * 40);
        }
        else
        {
            var (from, to) = City.TramRun(best);
            Vec2 a = City.Nodes[from].Pos, b = City.Nodes[to].Pos;
            double half = Vec2.Dist(a, b) / 2 - Math.Max(City.Nodes[from].Box, City.Nodes[to].Box) - 3;
            _line = new Track { Tram = true, At = (a + b) * 0.5, Dir = (b - a).Normalized, Half = half, TrainLength = 32, Cruise = TramSpeed };
            _nextTrainAt = Time + 2 + _rng.NextDouble() * 12;
        }
        _onRails = _waitedForRail = false;
    }

    private static double LineDistance(Track r, Vec2 p)
    {
        double a = MathUtil.Clamp(Vec2.Dot(p - r.At, r.Dir), -r.Half, r.Half);
        return Vec2.Dist(p, r.At + r.Dir * a);
    }

    /// <summary>The tram brakes for whatever is on the rails ahead of it, then picks up speed again.</summary>
    private void DriveTram(Track r, double dt)
    {
        double v = Math.Abs(r.TrainSpeed), look = v * v / (2 * 2.2) + 8;
        var h = r.Heading;
        var box = r.Pos + h * (r.TrainLength / 2 + look / 2);
        bool Blocks(Vec2 pos, Vec2 heading, double length, double width)
            => Vec2.Dist(pos, box) < look / 2 + length + 4 && BoxContact(box, h, look, r.Width + 0.8, pos, heading, length, width) != null;
        bool forUs = Blocks(Player.Pos, Player.Heading, Player.Length, Player.Width);
        bool blocked = forUs || Vehicles.Any(o => !o.Done && Blocks(o.Pos, o.Heading, o.Length, o.Width));
        if (forUs && v > 4) _tramBrakedForUs = true;
        v = blocked ? Math.Max(0, v - 2.6 * dt) : Math.Min(r.Cruise, v + 0.9 * dt);
        r.TrainSpeed = Math.Sign(r.TrainSpeed == 0 ? 1 : r.TrainSpeed) * Math.Max(v, 1e-3);
    }

    /// <summary>The tram is on the crossing point <paramref name="a"/> (along the line), or will be within <paramref name="horizon"/> seconds.</summary>
    private static bool TramComing(Track r, double a, double horizon)
    {
        if (!r.HasTrain) return false;
        double sg = Math.Sign(r.TrainSpeed);
        double toFront = (a - r.TrainS) * sg - r.TrainLength / 2;   // how far the front still has to go
        if (toFront < -r.TrainLength - 3) return false;              // already gone by
        if (toFront < 3) return true;                               // on it
        return toFront / Math.Max(Math.Abs(r.TrainSpeed), 1.5) < horizon;
    }

    /// <summary>For a vehicle about to cross the line: the gap to where it must wait, or MaxValue if the way is clear.</summary>
    private double RailStopGap(Vehicle v)
    {
        var r = _line;
        if (r == null || !LinesAbout) return double.MaxValue;
        var n = r.Dir.Right;
        double cos = Vec2.Dot(v.Heading, n);
        if (Math.Abs(cos) < 0.5) return double.MaxValue;                  // running alongside the line
        double d = Vec2.Dot(r.At - v.Pos, n) / cos;                         // along its heading to the rails
        double front = d - v.Length / 2;
        if (front > 90 || front < 1) return double.MaxValue;               // far away, or already on the rails
        double a = Vec2.Dot(v.Pos + v.Heading * d - r.At, r.Dir);
        if (Math.Abs(a) > r.Half + 5) return double.MaxValue;
        double band = r.Tram ? City.BoulevardHalf + 2.5 : r.Width / 2 + 4.5;
        bool hold = r.Tram ? TramComing(r, a, 7) : r.Busy;
        return hold ? Math.Max(0, front - band - 0.5) : double.MaxValue;
    }

    private void JudgeLine(Track r, double dt)
    {
        var p = Player;
        var n = r.Dir.Right;
        // How far the car's body reaches each side of the rails.
        double lo = double.MaxValue, hi = double.MinValue;
        foreach (var (fx, fy) in new[] { (1.0, 1.0), (1.0, -1.0), (-1.0, 1.0), (-1.0, -1.0) })
        {
            double c = Vec2.Dot(p.Pos + p.Heading * (fx * p.Length / 2) + p.Heading.Right * (fy * p.Width / 2) - r.At, n);
            lo = Math.Min(lo, c); hi = Math.Max(hi, c);
        }
        double a = Vec2.Dot(p.Pos - r.At, r.Dir);
        double band = r.Width / 2 + (r.Tram ? 0.4 : 1.2);
        bool on = Math.Abs(a) < r.Half && lo < band && hi > -band;
        double gap = Math.Max(0, Math.Min(Math.Abs(lo), Math.Abs(hi)) - band);   // from the nearer end of the car to the rails

        if (on && !_onRails)
        {
            // Just driven onto the rails.
            if (!r.Tram && r.Busy)
                Fault("rail-flashing", Severity.Eliminatory, "Crossed the railway with the lights flashing",
                    "Flashing red lights at a level crossing mean stop, as a red light does. A train cannot stop or swerve: wait until the lights are off and the barriers up.", "signs", 60);
            else if (r.Tram && TramComing(r, a, 4))
                Fault("rail-tram", Severity.Eliminatory, "Cut in front of the tram",
                    "Give way to trams wherever they come from: they cannot swerve, and need a long way to stop.", "priorities", 60);
            else if (_waitedForRail)
            {
                if (r.Tram) Pass("rail-tram-wait", "Waited for the tram", "You waited for the tram to go by before crossing its rails.", "priorities");
                else Pass("rail-wait", "Waited at the level crossing", "You stopped while the lights flashed and crossed once the barriers were up.", "signs");
            }
            _waitedForRail = false;
            _enteredBusy = r.Busy;
        }
        _onRails = on;

        if (!on && Math.Abs(a) < r.Half && gap < 40 && Math.Abs(p.U) < 0.5 && (r.Busy || r.Tram && TramComing(r, a, 10)))
            _waitedForRail = true;

        // Never stop on the rails: go over only when there is room beyond.
        if (on && !r.Tram && Math.Abs(p.U) < 0.4)
        {
            _railStill += dt;
            if (_railStill > 2)
                Fault("rail-stopped", r.Busy && !_enteredBusy ? Severity.Eliminatory : Severity.Serious, "Stopped on the level crossing",
                    "Cross a level crossing only if you can clear it without stopping: wait before it until there is room on the other side.", "signs", 60);
        }
        else _railStill = 0;

        if (_tramBrakedForUs)
        {
            _tramBrakedForUs = false;
            Fault("rail-tram-brake", Severity.Serious, "Made the tram brake",
                "Never stop on the tram rails or turn in front of a tram: it has priority and needs a long way to stop.", "priorities", 30);
        }
    }

    /// <summary>The train or the tram hits whatever is in its way: it does not give.</summary>
    private void RailCollisions()
    {
        if (ShownRail is not { HasTrain: true } r) return;
        var p = Player;
        if (Vec2.Dist(r.Pos, p.Pos) > r.Length / 2 + p.Length + 2) return;
        var c = BoxContact(p.Pos, p.Heading, p.Length, p.Width, r.Pos, r.Heading, r.Length, r.Width);
        if (c == null) return;
        var (nrm, depth, pt) = c.Value;
        p.Pos += nrm * (depth + 0.02);
        var (_, rel) = ApplyContact(pt, nrm, r.Heading * r.Speed, 0, 0.2, 0.4);
        DamagePlayer(pt, rel);
        if (rel > 0.8)
            Fault("collision-rail", Severity.Eliminatory, r.Tram ? "Collision with the tram" : "Collision with the train",
                "A train or a tram cannot stop or swerve. Never cross in front of one, and never stop on the rails.", r.Tram ? "priorities" : "signs", 30);
    }
}
