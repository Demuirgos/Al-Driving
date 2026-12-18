namespace ElDriving.Sim;

/// <summary>
/// Hazard perception: when something suddenly gets in the way (the vehicle ahead braking hard, a driver weaving, someone
/// stepping into the road), the time from the moment it appears to the moment the learner lifts off the accelerator.
/// Already off the accelerator counts as anticipation; still on it after 1.5 s is a slow reaction.
/// </summary>
public sealed partial class Simulation
{
    private const int NoHazard = int.MinValue;
    private int _hzKey = NoHazard;
    private double _hzAt, _hzSeenAt = -99;
    private bool _hzResponded, _hzFlagged, _reactionPraised;
    private string _hzWhat = "";

    /// <summary>A hazard is (or was a moment ago) in the learner's path: their braking is a reaction, not a planned slowdown.</summary>
    private bool HazardActive => Time - _hzSeenAt < 3;

    /// <summary>The nearest sudden hazard in the car's path within five seconds: who, what, and the time to reach it.</summary>
    private (int key, string what, double ttc)? FindHazard(double speed)
    {
        var h = Player.Heading;
        (int, string, double)? best = null;
        double bestTtc = 5;
        foreach (var v in Vehicles)
        {
            if (v.Done || IsObstacle(v) || Vec2.Dot(v.Heading, h) < 0.7) continue;
            var rel = v.Pos - Player.Pos;
            double f = Vec2.Dot(rel, h), l = Vec2.Dot(rel, h.Right);
            if (f <= 0 || f > 80 || Math.Abs(l) > 1.8) continue;
            bool sudden = v.Acc < -3.5 || v.Erratic != ErraticMode.None;
            double closing = speed - v.Speed * Vec2.Dot(v.Heading, h);
            if (!sudden || closing < 0.5) continue;
            double ttc = Math.Max(0, f - (v.Length + Player.Length) / 2) / closing;
            if (ttc < bestTtc) { bestTtc = ttc; best = (v.Id, v.Erratic != ErraticMode.None ? "a driver weaving ahead" : "the vehicle ahead braking hard", ttc); }
        }
        foreach (var q in Pedestrians)
        {
            if (q.State != PedState.Crossing) continue;
            var rel = q.Pos - Player.Pos;
            double f = Vec2.Dot(rel, h), l = Vec2.Dot(rel, h.Right);
            if (f < 1 || f > 70) continue;
            double t = f / Math.Max(speed, 0.5);
            double lAt = l + Vec2.Dot(q.Heading, h.Right) * q.Gait * Math.Min(t, 4);
            double half = Player.Width / 2 + 0.9;
            if (Math.Abs(l) > half && Math.Abs(lAt) > half && Math.Sign(l) == Math.Sign(lAt)) continue;
            if (t < bestTtc)
            {
                bestTtc = t;
                best = (-q.Id - 1, q.Animal ? "animals on the road" : q.Child ? "a child stepping into the road" : "a pedestrian stepping into the road", t);
            }
        }
        return best;
    }

    private void JudgeReactions(double speed)
    {
        var p = Player;
        bool off = p.Throttle < 0.08;
        var hz = speed > 4 && !Finished ? FindHazard(speed) : null;
        if (hz is not { } z)
        {
            if (Time - _hzSeenAt > 1.5) _hzKey = NoHazard;
            return;
        }
        bool fresh = z.key != _hzKey && (_hzKey == NoHazard || _hzResponded);
        _hzSeenAt = Time;
        if (fresh)
        {
            _hzKey = z.key; _hzAt = Time; _hzWhat = z.what; _hzFlagged = false;
            Exam.Hazards++;
            _hzResponded = off;
            if (off) Exam.Anticipated++;
            return;
        }
        if (z.key != _hzKey || _hzResponded) return;
        if (off)
        {
            _hzResponded = true;
            double rt = Time - _hzAt;
            Exam.ReactionSum += rt;
            Exam.ReactionWorst = Math.Max(Exam.ReactionWorst, rt);
            if (rt < 1.0 && !_reactionPraised && !_hzFlagged)
            {
                _reactionPraised = true;
                Pass("reaction", "Reacted quickly to a hazard",
                    $"You came off the accelerator {rt:0.0} s after {_hzWhat} appeared. A quick reaction is metres of stopping distance saved.", "speed");
            }
        }
        else if (!_hzFlagged && Time - _hzAt > 1.5)
        {
            _hzFlagged = true;
            Exam.SlowReactions++;
            Fault("reaction", Severity.Minor, $"Slow to react to {_hzWhat}",
                "You were still on the accelerator 1.5 s after the hazard appeared. Scan far ahead, keep a foot ready over the brake where something may happen, and come off the accelerator at once.",
                "speed", 10);
        }
    }
}
