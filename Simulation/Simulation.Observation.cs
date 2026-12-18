namespace ElDriving.Sim;

/// <summary>What the examiner measured beyond the faults: mirror routine, reactions, manoeuvres, the route.</summary>
public sealed class ExamStats
{
    /// <summary>Moments that called for a mirror check (signalling, slowing down, moving off, changing lanes, turning), and how many had one.</summary>
    public int MirrorChecksDue, MirrorChecksDone;
    /// <summary>Glances at each mirror, for the report.</summary>
    public int GlancesInterior, GlancesLeft, GlancesRight;
    /// <summary>Hazards the learner had to react to: how many, how fast on average and at worst (s), and how many were anticipated.</summary>
    public int Hazards, Anticipated, SlowReactions;
    public double ReactionSum, ReactionWorst;
    public double ReactionMean => Hazards - Anticipated > 0 ? ReactionSum / (Hazards - Anticipated) : 0;
    /// <summary>Turns taken off the planned route (not a fault in itself), and the independent-driving stretch.</summary>
    public int WrongTurns;
    public double IndependentDistance;
    /// <summary>Hill starts, and those made without rolling back or stalling.</summary>
    public int HillStarts, CleanHillStarts;
    /// <summary>The examiner's tasks: asked, completed well.</summary>
    public int TasksGiven, TasksDone;
    /// <summary>The emergency stop: reaction (s) and stopping distance (m), if one was asked.</summary>
    public double EmergencyReaction = -1, EmergencyDistance = -1;
}

/// <summary>
/// Where the learner looks. In the driver's seat the renderer sends the head's direction (<see cref="DriveAxes.LookYaw"/>,
/// <see cref="DriveAxes.LookPitch"/>); the examiner turns it into glances at the interior mirror, the door mirrors, and
/// head turns to either side. Then the mirror routine: mirrors before signalling, before slowing down, before moving off,
/// before changing lanes and before turning (Art. 42: make sure you can do it without danger).
/// </summary>
public sealed partial class Simulation
{
    public ExamStats Exam { get; } = new();

    private double _mirrorInAt = -99, _mirrorLeftAt = -99, _mirrorRightAt = -99;
    private InputKeys _prevGaze;
    private int _msmPrevSignal;
    private double _msmSignalCheckAt = double.NaN, _msmBrakeCheckAt = double.NaN;
    private int _msmSignalSide;
    private double _msmPrevBrake;
    private bool _msmPraised;
    private int _msmNode = -1;

    // Where the mirrors are from the driver's seat (Morocco: the driver sits on the left), with some slack for the
    // different vehicles; a glance at a door mirror is low, a look out of the side window is level.
    private const double InteriorYaw0 = 0.22, InteriorYaw1 = 0.8, InteriorPitch = 0.03;
    private const double LeftMirrorYaw0 = -1.15, LeftMirrorYaw1 = -0.45, LeftMirrorPitch = -0.08;
    private const double RightMirrorYaw0 = 0.8, RightMirrorYaw1 = 1.5, RightMirrorPitch = -0.05;
    private const double HeadTurn = 0.6;

    /// <summary>Classifies the head direction into glances and head turns; returns the keys with those flags added.</summary>
    private InputKeys ObserveGaze(InputKeys keys, DriveAxes axes)
    {
        if (keys.HasFlag(InputKeys.Cockpit) && (axes.LookYaw != 0 || axes.LookPitch != 0))
        {
            double y = axes.LookYaw, p = axes.LookPitch;
            bool interior = y >= InteriorYaw0 && y <= InteriorYaw1 && p >= InteriorPitch;
            bool left = y >= LeftMirrorYaw0 && y <= LeftMirrorYaw1 && p <= LeftMirrorPitch;
            bool right = y >= RightMirrorYaw0 && y <= RightMirrorYaw1 && p <= RightMirrorPitch;
            if (interior) keys |= InputKeys.MirrorInterior;
            if (left) keys |= InputKeys.MirrorLeft;
            if (right) keys |= InputKeys.MirrorRight;
            if (!left && y < -HeadTurn) keys |= InputKeys.LookLeft;
            if (!right && !interior && y > HeadTurn) keys |= InputKeys.LookRight;
        }
        if (!keys.HasFlag(InputKeys.Cockpit)) return keys;
        var fresh = keys & ~_prevGaze;
        _prevGaze = keys;
        if (keys.HasFlag(InputKeys.MirrorInterior)) { _mirrorInAt = Time; if (fresh.HasFlag(InputKeys.MirrorInterior)) Exam.GlancesInterior++; }
        if (keys.HasFlag(InputKeys.MirrorLeft)) { _mirrorLeftAt = Time; if (fresh.HasFlag(InputKeys.MirrorLeft)) Exam.GlancesLeft++; }
        if (keys.HasFlag(InputKeys.MirrorRight)) { _mirrorRightAt = Time; if (fresh.HasFlag(InputKeys.MirrorRight)) Exam.GlancesRight++; }
        return keys;
    }

    /// <summary>A glance in the interior mirror, or in the door mirror on that side (-1 left, +1 right, 0 either), within the last seconds.</summary>
    private bool CheckedMirror(int side, double within) => Time - _mirrorInAt < within || DoorMirror(side, within);

    private bool DoorMirror(int side, double within) => side < 0 ? Time - _mirrorLeftAt < within : side > 0 ? Time - _mirrorRightAt < within
        : Time - _mirrorLeftAt < within || Time - _mirrorRightAt < within;

    /// <summary>The mirror routine around signals and braking (every tick, after the examiner's rule checks).</summary>
    private void JudgeMirrors(double speed)
    {
        var p = Player;
        // Signal switched on: a mirror check from a few seconds before to just after.
        if (p.Signal != _msmPrevSignal)
        {
            if (p.Signal != 0 && speed > 2 && !_parkPhase && !Finished) { _msmSignalCheckAt = Time + 1; _msmSignalSide = p.Signal; }
            _msmPrevSignal = p.Signal;
        }
        if (!double.IsNaN(_msmSignalCheckAt) && Time >= _msmSignalCheckAt)
        {
            _msmSignalCheckAt = double.NaN;
            MirrorDue(_msmSignalSide, 6, "Signalled without checking the mirrors",
                $"Mirror, signal, manoeuvre: look in the interior mirror and the {(_msmSignalSide < 0 ? "left" : "right")} door mirror before you indicate, so you know who your signal affects.");
        }

        // Slowing down for a planned reason (not a reaction to a sudden hazard): mirror first, for whoever follows.
        double brake = p.BrakePedal;
        if (brake > 0.2 && _msmPrevBrake <= 0.05 && speed > 8 && !HazardActive && !Finished) _msmBrakeCheckAt = Time + 0.6;
        _msmPrevBrake = brake;
        if (!double.IsNaN(_msmBrakeCheckAt) && Time >= _msmBrakeCheckAt)
        {
            _msmBrakeCheckAt = double.NaN;
            if (!HazardActive && !EmergencyStopActive)
                MirrorDue(0, 7, "Slowed down without checking the interior mirror",
                    "Before you brake, glance in the interior mirror: the driver behind may be too close to stop. Then brake early and progressively.",
                    cooldown: 25);
        }

        // Entering a junction to turn: the door mirror on that side (a scooter or cyclist may be coming up beside you).
        if (Nav.InNode >= 0 && _msmNode != Nav.InNode)
        {
            _msmNode = Nav.InNode;
            int side = p.Signal;
            if (side != 0 && !_parkPhase && !City.Nodes[Nav.InNode].Roundabout)
                MirrorDue(side, 9, $"Turned {(side < 0 ? "left" : "right")} without checking the {(side < 0 ? "left" : "right")} mirror",
                    side > 0 ? "Before turning right, check the right door mirror: a cyclist or a scooter may be riding along the kerb beside you."
                             : "Before turning left, check the interior and left mirrors: someone may be overtaking you.",
                    interiorCounts: side < 0);
        }
        else if (Nav.InNode < 0) _msmNode = -1;
    }

    /// <summary>Changing lanes or pulling out (from the lane and overtaking checks): mirror on that side first.</summary>
    private void JudgeMirrorsBeforeMove(bool toLeft, string what)
        => MirrorDue(toLeft ? -1 : 1, 6, $"{what} without checking the mirrors",
            $"Mirror, signal, manoeuvre: interior mirror, then the {(toLeft ? "left" : "right")} door mirror and a glance over your shoulder, before you move across.");

    /// <summary>Moving off from a standstill the examiner asked for (or the first one): mirrors, then the blind spot.</summary>
    private void JudgeMirrorsMovingOff()
        => MirrorDue(-1, 8, "Moved off without checking the mirrors",
            "Before moving off: interior mirror, left door mirror, then a look over your left shoulder for a car or scooter coming up beside you.");

    /// <summary>One moment that called for a mirror check: counted, and a fault if it was missed (only judged from the driver's seat).</summary>
    private void MirrorDue(int side, double within, string title, string detail, double cooldown = 8, bool interiorCounts = true)
    {
        if (!Observing) return;
        Exam.MirrorChecksDue++;
        bool ok = interiorCounts ? CheckedMirror(side, within) : DoorMirror(side, within);
        if (ok)
        {
            Exam.MirrorChecksDone++;
            if (!_msmPraised && Exam.MirrorChecksDone >= 3)
            {
                _msmPraised = true;
                Pass("mirrors", "Mirror, signal, manoeuvre",
                    "You checked your mirrors before signalling, slowing down and changing position. Keep it up: it is what an examiner watches for all the way.", "observation");
            }
            return;
        }
        Fault("mirrors", Severity.Minor, title,
            detail + " (In the driver's seat: U, I and O glance at the left, interior and right mirrors, or look with the mouse.)", "observation", cooldown);
    }
}
