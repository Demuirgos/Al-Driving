namespace ElDriving.Sim;

/// <summary>
/// Reserved lanes: the bus lanes along some boulevards and the cycle lanes of some one-way streets (see Edge.BusLane,
/// Edge.CycleLane). The learner may cross them to turn right, to reach the kerb or to get round an obstacle, but not drive in them.
/// </summary>
public sealed partial class Simulation
{
    private double _busLaneTime, _cycleLaneTime;

    private void CheckReservedLanes(double dt, double speed)
    {
        if (Nav.InNode >= 0) return;   // crossing a junction: the count waits
        if (Nav.Edge < 0 || InCarPark || Player.Disabled) { _busLaneTime = _cycleLaneTime = 0; return; }
        var e = City.Edges[Nav.Edge];
        // Just before a junction where you turn right (the line is broken there), or getting ready to pull in: allowed.
        bool excused = Nav.DistToBox < 30 && NextTurnIsRight() || Player.Signal == 1 || ParkTask != ParkKind.None && Vec2.Dist(Player.Pos, ParkPos) < 50
                       || Player.Hazard || speed < 0.3 && Nav.Surface == Surface.Sidewalk;
        double right = Nav.LatOwn + Player.Width / 2;   // the right-hand side of the car, from the centreline

        bool inBus = e.BusLane && Nav.LatOwn > e.LaneOff - City.LaneWidth / 2;
        bool inCycle = e.CycleLane && right > Edge.CycleLaneEdge + 0.25;
        if (inBus && !excused && speed > 0.5)
        {
            _busLaneTime += dt;
            if (_busLaneTime > 3)
            {
                _busLaneTime = -10;
                Fault("bus-lane", Severity.Serious, "Drove in the bus lane",
                    "The lane marked BUS is reserved for buses (and taxis where a panel says so). Keep to the general lane; enter the bus lane only just before turning right, where its line is broken.", "sharing", 30);
            }
        }
        else if (!inBus) _busLaneTime = Math.Max(0, _busLaneTime - dt);   // excused for a moment: the count waits

        if (inCycle && !excused)
        {
            _cycleLaneTime += dt;
            if (_cycleLaneTime > 2.5)
            {
                _cycleLaneTime = -10;
                Fault("cycle-lane", Severity.Serious, "Drove in the cycle lane",
                    "The lane with the bicycle symbol is for cyclists only: do not drive, stop or park in it. Check it in the mirror and over your shoulder before crossing it to turn right.", "vulnerable", 30);
            }
        }
        else if (!inCycle) _cycleLaneTime = Math.Max(0, _cycleLaneTime - dt);
    }

    /// <summary>Does the planned route turn right at the next junction?</summary>
    private bool NextTurnIsRight()
    {
        if (Route.Count < 2 || Route[0] != Nav.Toward) return false;
        var a = City.Nodes[Route[0]].Pos; var dOut = City.Nodes[Route[1]].Pos - a;
        if (dOut.Length < 1e-3) return false;
        dOut = dOut * (1 / dOut.Length);
        return Vec2.Dot(Nav.TravelDir, dOut) < 0.5 && Vec2.Cross(Nav.TravelDir, dOut) > 0;
    }
}
