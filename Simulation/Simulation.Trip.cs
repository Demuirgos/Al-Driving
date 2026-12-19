namespace ElDriving.Sim;

/// <summary>
/// A cruise of the trip (see <see cref="Trip"/>): the autopilot drives from where the last situation ended to where the
/// next one is staged, by way of <paramref name="Via"/> when that is too close for a proper stretch of road.
/// </summary>
/// <param name="TargetEdge">The edge the next situation starts on, entered from <paramref name="EntryNode"/>.</param>
/// <param name="Target">Where its car starts.</param>
/// <param name="Via">A node to pass through first (-1: none).</param>
public sealed record CruiseLeg(Vec2 Pos, double Angle, double Speed, int TargetEdge, int EntryNode, Vec2 Target, int Via = -1);

public sealed partial class Simulation
{
    /// <summary>A cruise of the trip has brought the car to the start of the next situation.</summary>
    public bool CruiseArrived { get; private set; }

    /// <summary>Where this situation's car starts, for the cruise that leads to it.</summary>
    public CruiseLeg CruiseTo(Vec2 pos, double angle, double speed, int via = -1)
        => new(pos, angle, speed, Nav.Edge, Nav.From, Player.Pos, via);

    /// <summary>Where the car is, for the trip's heading: the district, or the kind of road.</summary>
    public string PlaceName => Nav.Toward >= 0 ? LegLabel(Nav.Toward) : "";

    private void ApplyCruiseConfig()
    {
        if (Config.Cruise is null) return;
        Config.Tour = false;
        Config.Parking = 0;
        Config.DayNight = false;
        Config.ExaminerTasks = false;
        Config.Behaviour = 0;
        Config.Probationary = false;
        Config.Transmission = Transmission.Automatic;
        Config.Lessons = new HashSet<string>();
        Player.SetModel(CarModel.Sedan);
        Autopilot = true;
    }

    private void SetupCruise()
    {
        var c = Config.Cruise!;
        Player.Pos = c.Pos;
        Player.Angle = c.Angle;
        Player.Speed = c.Speed;
        Player.Belt = true;
        _beltChecked = _movedOff = true;
        DestEdge = c.TargetEdge;
        DestPoint = c.Target;
        _destEntry = c.EntryNode;
        if (c.Via >= 0) Waypoints.Add(c.Via);
        LegsTotal = Waypoints.Count + 1;
        UpdateNav(initial: true);
    }

    /// <summary>After the physics, in a cruise: the traffic, the route, and whether the next situation is here.</summary>
    private void EndCruiseTick(double dt)
    {
        MaintainTraffic();
        UpdateGuidance();
        Dt = dt;
        BreakDeadlock();
        var c = Config.Cruise!;
        var to = c.Target - Player.Pos;
        bool onIt = Nav.Edge == c.TargetEdge && Nav.From == c.EntryNode && Waypoints.Count == 0;
        if (onIt && to.Length < 40 && Vec2.Dot(to, Player.Heading) < 2 || to.Length < 5) CruiseArrived = true;
    }

    private double _cruiseStill;

    /// <summary>
    /// The trip is playing out a wrong answer. The road users of the situation then drive on as if the learner were not
    /// there, as they would if they had not seen the mistake coming: the learner sees where it leads.
    /// </summary>
    private bool TripMistake => Config.Trip && Situation != null && GuidedPhase == GuidedPhase.Playing && _answer > 0;

    /// <summary>While a road user of the situation decides what to do (see <see cref="TripMistake"/>).</summary>
    private bool _blindToPlayer;

    /// <summary>
    /// Now and then two drivers end up nose to side in a junction, each waiting for the other. On a free drive the learner
    /// sorts it out; on a cruise, after a while, the one standing in the way drives off out of the picture.
    /// </summary>
    private void BreakDeadlock()
    {
        _cruiseStill = Math.Abs(Player.U) < 0.3 ? _cruiseStill + Dt : 0;
        if (_cruiseStill < 10) return;
        // Waiting at a red light is no deadlock.
        if (Nav.InNode < 0 && Nav.Toward >= 0 && City.Nodes[Nav.Toward] is var n && City.ControlFor(n, Nav.TravelDir) == ApproachControl.Light
            && City.LightFor(n, Nav.TravelDir, Time) != LightColor.Green && Nav.DistToBox < 40)
            return;
        foreach (var v in Vehicles)
        {
            if (v.Done || v.Kind == VehicleKind.Parked || v.Stationed || v.Speed > 0.5) continue;
            var rel = v.Pos - Player.Pos;
            if (rel.Length < 16 && Vec2.Dot(rel, Player.Heading) > 0 && Math.Abs(Vec2.Dot(rel, Player.Heading.Right)) < 3.5) { v.Done = true; _cruiseStill = 5; }
        }
    }

    /// <summary>
    /// The run-up of a situation, at once: straight to the question. After a wrong answer the trip starts the situation
    /// again and comes back here, so that the learner can pick another answer.
    /// </summary>
    public void SkipToDecision(double limit = 120)
    {
        while (Situation != null && GuidedPhase == GuidedPhase.Approach && Time < limit) Tick(1 / 30.0, InputKeys.None);
    }
}
