namespace ElDriving.Sim;

/// <summary>The live examiner: watches the player continuously and on intersection entry/exit.</summary>
public sealed partial class Simulation
{
    private int _approachNode = -1;
    private double _approachMinSpeed = 99;
    private bool _sawPriorityVehicle;
    private bool _waitedAtRed;
    private double _hesitation;
    private bool _enterSignalLeft, _enterSignalRight;

    private double _speedTime, _belowLimitTime;
    private bool _speedFlagged;
    private int _schoolEdge = -1;
    private bool _schoolSpeeding;

    private double _wrongSideTime;
    private double _oneWayTime;
    private int _oneWayFlaggedEdge = -1;
    private double _tailTime;
    private bool _beltChecked;

    private int _emergencyId = -1;
    private double _emergencyBehind;
    private bool _emergencyMadeWay, _emergencyFlagged;

    private double _brakeTestStartGap;

    private bool _horn;
    // single-lane sections
    private int _narrowEdge = -1;
    private bool _narrowInside, _narrowWaited, _narrowFlagged;
    private double _narrowHesitation;
    // continuous line, lanes, overtaking
    private double _lineTime;
    private bool _wasLeftLane;
    private double _leftLaneTime;
    private double _pullOutAt = -99;
    private bool _pullOutSignalled;
    private Vehicle? _justPassed;
    private double _passedAt = -99;
    private readonly Dictionary<int, double> _aheadSide = new();

    private void Evaluate(double dt)
    {
        double speed = Math.Abs(Player.Speed);
        double kmh = MathUtil.Kmh(speed);

        // Seat belt, or helmet (checked once, when the vehicle first gets going).
        if (!_beltChecked && speed > 2)
        {
            _beltChecked = true;
            if (Player.Profile.TwoWheeler)
            {
                if (!Player.Belt)
                    Fault("helmet", Severity.Serious, "Rode off without your helmet",
                        "An approved helmet is compulsory for the rider and the passenger of a motorcycle. Put it on (B) before moving off.", "safety");
                else Pass("helmet", "Helmet on before moving off", "Good habit: helmet on and fastened before the motorcycle moves.", "safety");
            }
            else if (!Player.Belt)
                Fault("seatbelt", Severity.Serious, "Drove off without your seat belt",
                    "The seat belt is compulsory for every occupant, front and rear. Buckle up (B) before moving off.", "safety");
            else Pass("seatbelt", "Seat belt fastened before moving off", "Good habit: belt on before the car moves.", "safety");
        }

        CheckLights(dt, speed);
        CheckMainBeam(dt);
        CheckHazards(dt, speed);
        CheckPedestrians(speed);
        CheckCollisions();
        JudgeControl(dt, speed);
        // In a car park the street rules do not apply: walking pace, eyes everywhere.
        if (InCarPark)
        {
            if (kmh > 22) Fault("lot-speed", Severity.Minor, "Too fast in the car park",
                "Drive at walking pace in a car park (about 10–20 km/h): people walk between the cars and doors open.", "vulnerable", 15);
            return;
        }
        TrackApproach(dt);
        CheckSpeed(dt, kmh);
        CheckPosition(dt, speed);
        CheckFollowingDistance(dt, speed);
        CheckEmergencyVehicles(dt);
        CheckNarrow(dt, speed);
        CheckLanes(dt, speed);
        CheckReservedLanes(dt, speed);
        CheckOvertaking(speed);
        CheckAnimals(speed);
        JudgeRoad(dt, speed);
        JudgeLaw(dt, speed);
    }

    // ------------------------------------------------------------------ intersections

    private double _noLightsTime;
    private bool _lightsPraised;

    /// <summary>Dipped headlights from dusk to dawn (F).</summary>
    private void CheckLights(double dt, double speed)
    {
        bool dark = Darkness >= 0.5;
        if (!dark && !PoorVisibility) { _noLightsTime = 0; return; }
        if (Player.Lights)
        {
            _noLightsTime = 0;
            if (!_lightsPraised && speed > 2)
            {
                _lightsPraised = true;
                Pass("lights", dark ? "Headlights on in the dark" : "Headlights on in poor visibility", "Dipped headlights let you see and, above all, be seen.", "safety");
            }
            return;
        }
        if (speed < 2) return;
        _noLightsTime += dt;
        if (_noLightsTime > 4)
            Fault("no-lights", Severity.Serious, dark ? "Driving without headlights in the dark" : "No headlights in poor visibility",
                "From dusk to dawn, and whenever visibility is poor, switch on your dipped headlights (F). An unlit car is invisible to others.", "safety", 30);
    }

    private void TrackApproach(double dt)
    {
        if (Nav.InNode >= 0 || Nav.Edge < 0) return;
        var node = City.Nodes[Nav.Toward];
        if (_approachNode != node.Id)
        {
            _approachNode = node.Id;
            _approachMinSpeed = 99;
            _sawPriorityVehicle = false;
            _waitedAtRed = false;
            _hesitation = 0;
        }
        double speed = Math.Abs(Player.Speed);
        if (Nav.DistToBox < 12) _approachMinSpeed = Math.Min(_approachMinSpeed, speed);

        var ctrl = City.ControlFor(node, Nav.TravelDir);
        if (Nav.DistToBox < 30)
        {
            foreach (var v in Vehicles)
            {
                if (IsObstacle(v)) continue;
                if (TryApproach(v, out var n, out var d, out var dist) && n == node.Id && dist < 30
                    && !d.SameDir(Nav.TravelDir) && City.HasPriorityOver(node, d, Nav.TravelDir))
                    _sawPriorityVehicle = true;
            }
        }
        if (ctrl == ApproachControl.Light && Nav.DistToBox < 15 && speed < 0.3
            && City.LightFor(node, Nav.TravelDir, Time) == LightColor.Red)
            _waitedAtRed = true;

        if (node.Roundabout)
        {
            var entry = City.RingEntry(node, Nav.TravelDir, City.Edges[Nav.Edge].LaneOffsetFor);
            if (Nav.DistToBox < 30 && !RingClear(Player, node, entry, 2.2)) _sawPriorityVehicle = true;
            if (speed < 0.3 && Nav.DistToBox < 6 && RingClear(Player, node, entry, 2.4) && !VehicleAheadOfPlayer(10))
            {
                _hesitation += dt;
                if (_hesitation > 6)
                {
                    _hesitation = -999;
                    Fault("hesitation", Severity.Minor, "Hesitation at the roundabout",
                        "Nobody was coming round towards you. When the ring is clear on your left, enter without stopping.", "priorities", 20);
                }
            }
            return;
        }

        // Hesitation: stopped at a junction where nothing stops you.
        bool havePriority = ctrl is ApproachControl.Major or ApproachControl.Free or ApproachControl.PriorityRight
            || (ctrl == ApproachControl.Light && City.LightFor(node, Nav.TravelDir, Time) == LightColor.Green);
        if (havePriority && speed < 0.3 && Nav.DistToBox < 8 && Nav.Surface == Surface.Road
            && ConflictsClear(Player, node, Nav.TravelDir) && BoxClear(Player, node, Nav.TravelDir, false)
            && !VehicleAheadOfPlayer(12))
        {
            _hesitation += dt;
            if (_hesitation > 6)
            {
                _hesitation = -999; // once per approach
                Fault("hesitation", Severity.Minor, "Hesitation at a junction where you had priority",
                    ctrl == ApproachControl.Light
                        ? City.Directed?.Node == node.Id ? "The officer was showing you his side: that means go. Move off without delay."
                            : "The light was green and the junction was clear. Excessive hesitation disrupts traffic."
                        : "Nobody had priority over you here. Take your priority when it is safe — waiting without reason confuses other drivers.",
                    "priorities", 20);
            }
        }
    }

    private bool VehicleAheadOfPlayer(double range)
    {
        var h = Player.Heading;
        foreach (var v in Vehicles)
        {
            var rel = v.Pos - Player.Pos;
            double f = Vec2.Dot(rel, h);
            if (f > 0 && f < range + v.Length / 2 && Math.Abs(Vec2.Dot(rel, h.Right)) < 2) return true;
        }
        return false;
    }

    private Vehicle? FindPriorityConflict(Node node, Vec2 dirIn)
    {
        if (node.Roundabout) return null;
        foreach (var v in Vehicles)
        {
            if (IsObstacle(v)) continue;
            if (InBox(v.Pos, node, 0.5) && Math.Abs(Vec2.Dot(v.Heading, dirIn)) < 0.8 && v.Speed > 0.5) return v;
            if (!TryApproach(v, out var n, out var d, out var dist) || n != node.Id) continue;
            if (d.SameDir(dirIn) || !City.HasPriorityOver(node, d, dirIn)) continue;
            if (v.Speed > 1 && dist < 30 && dist / v.Speed < 3.0) return v;
            if (dist < 2 && v.Speed > 0.3) return v;
        }
        return null;
    }

    private void OnEnterNode(Node node)
    {
        if (OnCircuit && Drill != null) AdvanceLap(node.Id);
        else if (Waypoints.Count > 0 && Waypoints[0] == node.Id)
        {
            string done = LegLabel(node.Id);
            Waypoints.RemoveAt(0);
            _routeKeyEdge = -2; // recompute the route for the next stage
            AddEvent(new DriveEvent(Time, Severity.Info, "stage", $"Stage reached: {done}",
                Waypoints.Count > 0 ? $"Next: {LegLabel(Waypoints[0])}." : Config.Tour ? "Now drive back into town to the destination." : "Now on to the destination.", "basics"));
        }
        if (Nav.EnteredFromEdge < 0) return;
        var dirIn = Nav.EnteredDir;
        double kmhIn = MathUtil.Kmh(Math.Abs(Player.Speed));
        JudgeEnterNode(node, dirIn);

        if (node.Roundabout)
        {
            var entry = City.RingEntry(node, dirIn, City.Edges[Nav.EnteredFromEdge].LaneOffsetFor);
            if (!RingClear(Player, node, entry, 1.3))
                Fault("roundabout-yield", Severity.Eliminatory, "Did not give way on entering the roundabout",
                    "At a roundabout with give-way signs, vehicles already on the ring have priority. Wait for a gap on your left before entering.",
                    "priorities", 5);
            else if (_sawPriorityVehicle && _approachMinSpeed < 3)
                Pass("roundabout-yield", "Gave way at the roundabout", "You let the traffic already on the ring go first, then entered.", "priorities");
            if (kmhIn > 35)
                Fault("roundabout-speed", Severity.Serious, $"Entered the roundabout too fast ({kmhIn:0} km/h)",
                    "Slow down well before a roundabout: you must be able to give way and to follow the ring.", "priorities", 10);
            return;
        }

        // Bends on country and mountain roads.
        if (node.Degree == 2 && node.Zone != Zone.City && node.Zone != Zone.Motorway && Nav.EnteredFromEdge >= 0)
        {
            var outE = City.Edges[node.Edges.First(id => id != Nav.EnteredFromEdge)];
            var dOut = (City.Nodes[outE.Other(node.Id)].Pos - node.Pos).Normalized;
            if (Vec2.Dot(dirIn, dOut) < 0.5 && kmhIn > 38)
                Fault("bend-speed", Severity.Serious, $"Took the bend too fast ({kmhIn:0} km/h)",
                    "Slow down BEFORE a bend, while you are still going straight, so you stay in your lane round it.", "speed", 8);
        }
        var ctrl = City.ControlFor(node, dirIn);
        _enterSignalLeft = Time - _signalLeftAt < 3.5;
        _enterSignalRight = Time - _signalRightAt < 3.5;
        bool tracked = _approachNode == node.Id;
        bool faulted = false;

        if (ctrl == ApproachControl.Stop && tracked)
        {
            if (_approachMinSpeed > 0.4)
            {
                faulted = Fault("stop", Severity.Eliminatory, "Did not stop at the STOP sign",
                    $"A STOP sign means a complete stop at the line — wheels no longer turning — then giving way to all traffic. Your lowest speed was {MathUtil.Kmh(_approachMinSpeed):0} km/h.",
                    "signs", 3);
            }
        }

        if (ctrl == ApproachControl.Light && node.Id != _officerNode)   // a police officer's signals come before the lights
        {
            var color = City.LightFor(node, dirIn, Time);
            bool officer = City.Directed?.Node == node.Id;
            if (officer && color == LightColor.Red)
                faulted = Fault("officer", Severity.Eliminatory, "Did not obey the police officer",
                    "When an officer directs the traffic, follow him, not the lights. Front or back towards you: stop. Side towards you: go.", "signs", 3);
            else if (officer)
            {
                if (_waitedAtRed)
                    Pass("officer", "Followed the police officer's signals", "You waited while he held your road and went when he showed you his side.", "signs");
            }
            else if (color == LightColor.Red && City.RedFor(node, dirIn, Time) > 0.6)
                faulted = Fault("red-light", Severity.Eliminatory, "Ran a red light",
                    "A red light means stop at the line until it turns green. Crossing on red is one of the most dangerous offences.", "signs", 3);
            else if (_waitedAtRed)
                Pass("red-light", "Waited for the green light", "You stopped at the red light and moved off on green.", "signs");
        }

        var conflict = FindPriorityConflict(node, dirIn);
        if (conflict != null)
        {
            bool inBox = InBox(conflict.Pos, node, 0.5);
            switch (ctrl)
            {
                case ApproachControl.Stop:
                case ApproachControl.Yield:
                    faulted |= Fault("yield", Severity.Eliminatory, "Failed to give way (refus de priorité)",
                        ctrl == ApproachControl.Stop
                            ? "After stopping at a STOP sign you must let every vehicle on the main road pass before entering."
                            : "A YIELD (Cédez le passage) sign means you must let vehicles on the other road pass. Slow down, look, and only enter when the way is clear.",
                        "priorities", 3);
                    break;
                case ApproachControl.PriorityRight:
                    faulted |= Fault("priority-right", Severity.Eliminatory, "Did not give way to the vehicle on your right",
                        "At a junction without signs or lights, the rule is « priorité à droite »: the vehicle coming from your right goes first.",
                        "priorities", 3);
                    break;
                default:
                    if (inBox)
                        faulted |= Fault("box", Severity.Serious, "Entered a junction that was not clear",
                            "Even with priority or a green light, never enter a junction while another vehicle is still crossing it.",
                            "priorities", 5);
                    break;
            }
        }
        else if (!faulted)
        {
            if (ctrl == ApproachControl.Stop && tracked)
                Pass("stop", "Stopped completely at the STOP sign", "Full stop at the line, then entered when clear.", "signs");
            if (_sawPriorityVehicle && tracked && _approachMinSpeed < 2.5
                && ctrl is ApproachControl.Yield or ApproachControl.PriorityRight or ApproachControl.Stop)
                Pass("yield", ctrl == ApproachControl.PriorityRight ? "Gave way to the vehicle on your right" : "Gave way correctly",
                    "You let the vehicle with priority pass before entering the junction.", "priorities");
        }
    }

    private void OnExitNode(Node node, Edge edge)
    {
        var dirOut = node.Id == edge.A ? edge.Dir : -edge.Dir;
        JudgeExitNode(node, edge, dirOut);
        if (node.Roundabout)
        {
            if (Time - _signalRightAt > 3.5)
                Fault("signal", Severity.Minor, "No right signal when leaving the roundabout",
                    "Indicate right just before your exit so drivers waiting to enter know you are leaving the ring.", "priorities", 4);
            Player.Signal = 0;
            if (!edge.Allows(node.Id) && _oneWayFlaggedEdge != edge.Id)
            {
                _oneWayFlaggedEdge = edge.Id;
                Fault("one-way", Severity.Eliminatory, "Left the roundabout into a no-entry street",
                    "This exit is a one-way street coming towards you. Take the next exit.", "signs", 5);
            }
            return;
        }
        var dirIn = Nav.EnteredDir;
        double dot = Vec2.Dot(dirIn, dirOut);
        if (Math.Abs(dot) < 0.5 && Nav.EnteredFromEdge >= 0)
        {
            bool right = Vec2.Cross(dirIn, dirOut) > 0;
            bool signalled = right ? _enterSignalRight : _enterSignalLeft;
            // Turning left across the path of oncoming traffic that had priority.
            if (!right && node.Degree >= 3)
            {
                foreach (var v in Vehicles)
                {
                    if (IsObstacle(v) || v.Speed < 3) continue;
                    if (!TryApproach(v, out var n, out var d, out var dist) || n != node.Id || Vec2.Dot(d, dirIn) > -0.9) continue;
                    if (dist / v.Speed < 1.6 && v.Braking)
                    {
                        Fault("left-turn", Severity.Serious, "Turned left across oncoming traffic",
                            "When turning left you must give way to vehicles coming from the opposite direction. Wait in the junction until the way is clear.",
                            "priorities", 8);
                        break;
                    }
                }
            }
            if (!signalled)
                Fault("signal", Severity.Minor, $"No {(right ? "right" : "left")} turn signal",
                    "Announce every change of direction with your indicator early enough (Q = left, E = right) so others can anticipate.",
                    "sharing", 4);
            Player.Signal = 0;
        }
        if (!edge.Allows(node.Id) && _oneWayFlaggedEdge != edge.Id)
        {
            _oneWayFlaggedEdge = edge.Id;
            Fault("one-way", Severity.Eliminatory, "Entered a one-way street the wrong way (sens interdit)",
                "The red circle with a white bar means « No entry ». This street is one-way in the other direction.", "signs", 5);
        }
    }

    // ------------------------------------------------------------------ continuous checks

    private void CheckSpeed(double dt, double kmh)
    {
        if (Nav.Edge < 0) return;
        var edge = City.Edges[Nav.Edge];
        int limit = LimitFor(edge);

        // School zone bookkeeping.
        if (Nav.InNode < 0 && edge.School && _schoolEdge != edge.Id) { _schoolEdge = edge.Id; _schoolSpeeding = false; }
        if (Nav.InNode < 0 && !edge.School && _schoolEdge >= 0)
        {
            if (!_schoolSpeeding)
                Pass("school", "Respected the school-zone limit", "You kept to 30 km/h near the school.", "vulnerable");
            _schoolEdge = -1;
        }

        if (kmh > limit + 5)
        {
            _speedTime += dt; _belowLimitTime = 0;
            if (edge.School) _schoolSpeeding = true;
            if (_speedTime > 2 && !_speedFlagged)
            {
                _speedFlagged = true;
                Fault("speeding", kmh > limit + 20 ? Severity.Eliminatory : Severity.Serious,
                    $"Speeding: {kmh:0} km/h in a {limit} km/h zone",
                    !edge.School && limit < edge.SpeedLimit && Player.Profile.Heavy
                        ? $"Over 3.5 t, your limit is {Player.Profile.OpenRoadLimit} km/h outside towns and {Player.Profile.MotorwayLimit} km/h on the motorway, below the limit for cars."
                        : edge.School
                        ? "Near schools the limit is lowered because children can appear suddenly. Respect the sign."
                        : edge.Zone switch
                        {
                            Zone.Motorway => $"The limit on the motorway is {limit} km/h.",
                            Zone.Mountain => $"The limit here is {limit} km/h. On mountain roads, also adapt your speed to the bends and the slope.",
                            Zone.Rural => $"The limit here is {limit} km/h (100 km/h is the default outside built-up areas).",
                            _ => $"The limit here is {limit} km/h (60 km/h is the default inside built-up areas in Morocco)."
                        },
                    edge.School ? "vulnerable" : "speed", 0);
            }
        }
        else
        {
            _speedTime = 0;
            if (kmh <= limit) _belowLimitTime += dt;
            if (_belowLimitTime > 3) _speedFlagged = false;
        }
    }

    private void CheckPosition(double dt, double speed)
    {
        if (Nav.Surface == Surface.Sidewalk && speed > 0.5 && !NearParkingSpace)
        {
            if (City.ZoneAt(Player.Pos) == Zone.City)
                Fault("sidewalk", Severity.Serious, "Drove onto the pavement",
                    "The pavement belongs to pedestrians. Keep your wheels on the carriageway.", "vulnerable", 8);
            else
                Fault("sidewalk", Severity.Minor, "Drove onto the verge",
                    "Keep your wheels on the carriageway: the verge is for stopping in an emergency, not for driving.", "sharing", 10);
        }

        if (Nav.InNode >= 0 || Nav.Edge < 0) { _wrongSideTime = 0; return; }
        var edge = City.Edges[Nav.Edge];

        if (edge.OneWay != 0)
        {
            _wrongSideTime = 0;
            if (!edge.Allows(Nav.From) && speed > 1)
            {
                _oneWayTime += dt;
                if (_oneWayTime > 0.8 && _oneWayFlaggedEdge != edge.Id)
                {
                    _oneWayFlaggedEdge = edge.Id;
                    Fault("one-way", Severity.Eliminatory, "Drove the wrong way on a one-way street",
                        "This street is one-way. Driving against the flow is extremely dangerous.", "signs", 5);
                }
            }
            else _oneWayTime = 0;
            return;
        }

        var h = Player.Heading;
        bool passing = Vehicles.Any(v =>
        {
            if (IsObstacle(v) || Vec2.Dot(v.Heading, h) < 0.8) return false;
            var rel = v.Pos - Player.Pos;
            double f = Vec2.Dot(rel, h);
            return f > -v.Length - 8 && f < 30 && v.Speed < speed + 1.5 && Vec2.Dot(rel, h.Right) > 0.8;
        });
        bool obstacleNear = Vehicles.Any(v =>
        {
            if (!IsObstacle(v)) return false;
            var rel = v.Pos - Player.Pos;
            double f = Vec2.Dot(rel, h);
            double latOwnOfObstacle = Vec2.Dot(v.Pos - City.Nodes[Nav.From].Pos, Nav.TravelDir.Right);
            return f > -10 && f < 24 && latOwnOfObstacle > 0 && Vec2.Dist(v.Pos, Player.Pos) < 26;
        });

        bool inNarrow = edge.HasNarrow && Nav.S > (Nav.From == edge.A ? edge.Narrow0 : edge.Length - edge.Narrow1) - 14
                        && Nav.S < (Nav.From == edge.A ? edge.Narrow1 : edge.Length - edge.Narrow0) + 14;
        if (inNarrow) { _wrongSideTime = 0; _lineTime = 0; return; }

        // Continuous centre line: never cross it (no overtaking on the mountain road or near a hill crest).
        if (edge.NoOvertake && Nav.LatOwn < 0.35 && speed > 1 && !obstacleNear)
        {
            _lineTime += dt;
            if (_lineTime > 0.6)
            {
                _lineTime = -999;
                Fault("line", Severity.Serious, "Crossed the continuous centre line",
                    edge.Zone == Zone.Mountain
                        ? "On this mountain road the centre line is continuous: bends and slopes hide oncoming traffic. Never cross it, and never overtake here."
                        : "A continuous line forbids crossing — here because the top of the hill hides oncoming traffic. Wait for a broken line to overtake.",
                    "sharing", 12);
            }
        }
        else if (Nav.LatOwn > 0.8) _lineTime = 0;

        if (Nav.LatOwn < 0.4 && speed > 1)
        {
            double look = edge.Zone == Zone.City ? 28 : 28 + speed * 2.2;
            bool oncoming = Vehicles.Any(v =>
            {
                if (IsObstacle(v) || Vec2.Dot(v.Heading, h) > -0.7) return false;
                var rel = v.Pos - Player.Pos;
                double f = Vec2.Dot(rel, h);
                return f > 0 && f < look && Math.Abs(Vec2.Dot(rel, h.Right)) < 3.2;
            });
            if (oncoming)
            {
                if (obstacleNear)
                    Fault("oncoming", Severity.Eliminatory, "Did not give way to oncoming traffic",
                        "The obstacle was on YOUR side of the road, so the free lane belonged to the oncoming driver. Stop behind the obstacle and wait until the way is clear.",
                        "sharing", 8);
                else if (passing)
                    Fault("oncoming", Severity.Eliminatory, "Overtook with oncoming traffic",
                        "Only overtake when you can see that the opposite lane is clear for the whole manoeuvre. Otherwise stay behind.", "sharing", 8);
                else
                    Fault("oncoming", Severity.Eliminatory, "Endangered oncoming traffic",
                        "You were in the opposite lane with a vehicle coming towards you. Keep to the right.", "sharing", 8);
            }
        }

        if (Nav.LatOwn < -0.3 && speed > 1 && !obstacleNear && !passing && edge.Zone != Zone.Motorway)
        {
            _wrongSideTime += dt;
            if (_wrongSideTime > 2.5)
            {
                _wrongSideTime = 0;
                Fault("wrong-side", Severity.Serious, "Drove on the left side of the road",
                    "In Morocco you drive on the right. Keep to your lane unless you are overtaking or passing an obstacle.", "sharing", 15);
            }
        }
        else _wrongSideTime = Math.Max(0, _wrongSideTime - dt);
    }

    private void CheckPedestrians(double speed)
    {
        if (speed < 0.5) return;
        var h = Player.Heading;
        foreach (var p in Pedestrians)
        {
            if (p.State != PedState.Crossing || p.Animal) continue;
            var rel = p.Pos - Player.Pos;
            if (rel.Length > 25) continue;

            // Passing close to anyone crossing, wherever they cross: a near miss.
            double f = Vec2.Dot(rel, h), l = Vec2.Dot(rel, h.Right);
            if (f > -0.5 && f < Player.Length / 2 + 1.2 && Math.Abs(l) < Player.Width / 2 + 1.0 && speed > 4)
            {
                Fault("pedestrian-near", Severity.Serious, "Endangered a pedestrian",
                    p.Jaywalk
                        ? "The pedestrian was crossing where they should not, but you must still do everything to avoid them: slow down, leave room, be ready to stop."
                        : "You passed within a metre of someone crossing, at speed. Slow down and let pedestrians finish crossing.",
                    "vulnerable", 10);
                continue;
            }
            if (p.Jaywalk) continue;   // crossing away from a crossing: no priority, but see the near-miss check above

            // Crossing the line the pedestrian walks along while they are on the carriageway.
            var mid = (p.From + p.To) * 0.5;
            var across = (p.To - p.From).Normalized;
            double halfRoad = (p.To - p.From).Length / 2 - 0.7;
            var relCw = mid - Player.Pos;
            if (Math.Abs(Vec2.Dot(relCw, h)) > 2.2 || Math.Abs(Vec2.Dot(relCw, h.Right)) > halfRoad + 1) continue;
            double pedLat = Math.Abs(Vec2.Dot(p.Pos - mid, across));
            if (pedLat >= halfRoad + 0.3) continue;
            if (p.OnCrosswalk)
                Fault("pedestrian", Severity.Eliminatory, "Did not give way to a pedestrian on the crossing",
                    "A pedestrian engaged on (or clearly about to use) a zebra crossing has absolute priority. Slow down when approaching a crossing and stop.",
                    "vulnerable", 10);
            else
                Fault("pedestrian", Severity.Serious, "Did not give way to a pedestrian at the junction",
                    "When you turn into a street, pedestrians already crossing it have priority. Wait for them to reach the pavement.",
                    "vulnerable", 10);
        }
    }

    private void CheckCollisions()
    {
        var ph = Player.Heading;
        Vec2 PA(IRoadUser u, Vec2 h, double sgn) => u.Pos + h * (sgn * Math.Max(0, u.Length / 2 - u.Width / 2));
        double pr = Player.Width / 2;
        // Vehicles, parked cars and walls are solid bodies handled with the car's physics (ResolveWorldCollisions).
        foreach (var p in Pedestrians)
        {
            if (Vec2.Dist(p.Pos, Player.Pos) > 4) continue;
            foreach (var s1 in new[] { -1.0, 0, 1.0 })
                if (Vec2.Dist(PA(Player, ph, s1), p.Pos) < pr + 0.3)
                {
                    if (Math.Abs(Player.Speed) > 0.3)
                    {
                        if (p.Animal && p.Outfit == 6)
                            Fault($"hit-ped-{p.Id}", Severity.Eliminatory, "You hit an animal",
                                "On country roads, slow right down for herds and wait until every animal has crossed.", "vulnerable", 10);
                        else
                            Fault($"hit-ped-{p.Id}", Severity.Eliminatory, "You hit a pedestrian",
                                "Pedestrians are the most vulnerable road users. Slow down near crossings, schools and anywhere people may step out.",
                                "vulnerable", 10);
                    }
                    Player.Speed = 0;
                    break;
                }
        }
    }

    private void CheckFollowingDistance(double dt, double speed)
    {
        if (speed < 6 || Nav.InNode >= 0) { _tailTime = Math.Max(0, _tailTime - dt); return; }
        var h = Player.Heading;
        double best = double.MaxValue;
        foreach (var v in Vehicles)
        {
            if (IsObstacle(v) || Vec2.Dot(v.Heading, h) < 0.8) continue;
            var rel = v.Pos - Player.Pos;
            double f = Vec2.Dot(rel, h);
            if (f <= 0 || Math.Abs(Vec2.Dot(rel, h.Right)) > 1.8) continue;
            best = Math.Min(best, f - v.Length / 2 - Player.Length / 2);
        }
        if (best / speed < 1.0)
        {
            _tailTime += dt;
            if (_tailTime > 2.5)
            {
                _tailTime = 0;
                Fault("tailgating", Severity.Minor, "Following too closely",
                    $"You were {best:0} m behind at {MathUtil.Kmh(speed):0} km/h — under one second. Keep a distance that lets you stop if they brake suddenly (two seconds as a rule of thumb).",
                    "speed", 15);
            }
        }
        else _tailTime = Math.Max(0, _tailTime - dt);
    }

    private void CheckEmergencyVehicles(double dt)
    {
        var h = Player.Heading;
        foreach (var v in Vehicles)
        {
            if (!v.Siren) continue;
            if (_emergencyId != v.Id)
            {
                _emergencyId = v.Id; _emergencyBehind = 0; _emergencyMadeWay = false; _emergencyFlagged = false;
            }
            var rel = v.Pos - Player.Pos;
            double f = Vec2.Dot(rel, h);
            bool sameDir = Vec2.Dot(v.Heading, h) > 0.7;
            if (sameDir && f < -3 && f > -45 && Math.Abs(Vec2.Dot(rel, h.Right)) < 5)
            {
                _emergencyBehind += dt;
                double laneOff = Nav.Edge >= 0 ? City.Edges[Nav.Edge].DriveOff : City.LaneOffset;
                if (Nav.LatOwn > laneOff + 0.6 || Math.Abs(Player.Speed) < 3) _emergencyMadeWay = true;
                if (_emergencyBehind > 5 && !_emergencyMadeWay && !_emergencyFlagged)
                {
                    _emergencyFlagged = true;
                    Fault("emergency", Severity.Serious, "Did not make way for an emergency vehicle",
                        "When you hear a siren, move as far right as safely possible and slow down (or stop) so the ambulance can pass.",
                        "emergency", 20);
                }
            }
            else if (sameDir && f > 6 && _emergencyBehind > 1 && !_emergencyFlagged && _emergencyMadeWay)
            {
                _emergencyFlagged = true; // settled
                Pass("emergency", "Made way for the ambulance", "You moved over / slowed down and let the emergency vehicle through.", "emergency");
            }
        }
    }

    // ------------------------------------------------------------------ single-lane sections (mountain road)

    private void CheckNarrow(double dt, double speed)
    {
        if (Nav.Edge < 0 || Nav.InNode >= 0) return;
        var e = City.Edges[Nav.Edge];
        if (!e.HasNarrow) { _narrowEdge = -1; return; }
        if (_narrowEdge != e.Id * 2 + (Nav.From == e.A ? 0 : 1))
        {
            _narrowEdge = e.Id * 2 + (Nav.From == e.A ? 0 : 1);
            _narrowInside = _narrowWaited = _narrowFlagged = false; _narrowHesitation = 0;
        }
        double n0 = Nav.From == e.A ? e.Narrow0 : e.Length - e.Narrow1;
        double n1 = Nav.From == e.A ? e.Narrow1 : e.Length - e.Narrow0;
        bool priority = e.PriorityFrom == Nav.From;
        double front = Nav.S + Player.Length / 2;
        bool clear = NarrowClear(Player, e, Nav.From, priority);
        bool uphill = City.Nodes[Nav.Toward].Z > City.Nodes[Nav.From].Z;

        if (front < n0 && n0 - front < 32)
        {
            if (speed < 0.3 && !clear) _narrowWaited = true;
            // Priority (going uphill) but waiting for nothing.
            if (priority && speed < 0.3 && clear && !VehicleAheadOfPlayer(10))
            {
                _narrowHesitation += dt;
                if (_narrowHesitation > 5 && !_narrowFlagged)
                {
                    _narrowFlagged = true;
                    Fault("hesitation", Severity.Minor, e.Works ? "Hesitation: you had priority past the road works" : "Hesitation: you had priority in the narrow passage",
                        e.Works ? "The works were on the other side of the road and the blue sign gave YOU priority. Go past them at a moderate speed."
                                : "The blue sign gave YOU priority over oncoming traffic (and going uphill you have it anyway). Go through at a moderate speed.",
                        "sharing", 20);
                }
            }
        }
        if (!_narrowInside && front >= n0 && front < n1)
        {
            _narrowInside = true;
            if (!clear && !_narrowFlagged)
            {
                _narrowFlagged = true;
                Fault("narrow", Severity.Eliminatory, e.Works ? "Did not give way at the road works" : "Did not give way in the narrow passage",
                    priority
                        ? "Someone was already in the single-lane section. Even with priority, never drive into a narrow passage that is occupied."
                        : e.Works
                            ? "The works closed YOUR lane: the obstacle is on your side, so oncoming traffic goes first. Wait before the cones until the lane is clear."
                        : uphill
                            ? "The red-and-black sign told you to give way to oncoming traffic: wait before the narrow section until it is clear."
                            : "Going DOWNHILL on a narrow mountain road you must give way to vehicles coming up (and the sign said so). Wait at the wide part.",
                    "sharing", 10);
            }
            else if (!priority && _narrowWaited)
                Pass("narrow", e.Works ? "Gave way at the road works" : "Gave way at the narrow passage",
                    e.Works ? "The works were on your side: you let the oncoming traffic through first, then passed them." : uphill ? "You waited for the oncoming vehicle, as the give-way sign required." : "Going downhill, you waited for the vehicle coming up: correct.", "sharing");
            else if (priority && Vehicles.Any(v => v.StoppedTime > 0.5 && Vec2.Dist(v.Pos, Player.Pos) < 60 && Vec2.Dot(v.Heading, Player.Heading) < -0.5))
                Pass("narrow", "Used your priority in the narrow passage",
                    "The oncoming vehicle had to wait for you (you were going uphill / had the blue priority sign) and you went through without hesitating.", "sharing");
        }
    }

    // ------------------------------------------------------------------ motorway lanes

    private void CheckLanes(double dt, double speed)
    {
        // The box of a plain joint between two stretches of the same road (every ~70 m) does not interrupt the count; a real junction does.
        if (Nav.Edge < 0 || Nav.InNode >= 0) { if (Nav.InNode >= 0 && City.Nodes[Nav.InNode].Degree >= 3) _leftLaneTime = 0; return; }
        var e = City.Edges[Nav.Edge];
        // A boulevard whose outer lane is a bus lane has one lane for everyone else (see CheckReservedLanes).
        if (e.Zone != Zone.Motorway && e.Lanes < 2 || e.BusLane) { _leftLaneTime = 0; _wasLeftLane = false; return; }
        double boundary = e.LaneOff - City.LaneWidth / 2;
        bool left = Nav.LatOwn < boundary;
        if (left != _wasLeftLane && speed > 3)
        {
            bool signalled = left ? Time - _signalLeftAt < 4 : Time - _signalRightAt < 4;
            JudgeLaneChange(left);
            if (!signalled)
                Fault("lane-signal", Severity.Minor, "Changed lanes without signalling",
                    "Check your mirrors and blind spot, then indicate BEFORE every lane change on the motorway.", "sharing", 8);
            _wasLeftLane = left;
            Player.Signal = 0;
        }
        // Keep right unless overtaking.
        var h = Player.Heading;
        bool overtaking = Vehicles.Any(v =>
        {
            if (Vec2.Dot(v.Heading, h) < 0.8) return false;
            var rel = v.Pos - Player.Pos;
            double f = Vec2.Dot(rel, h), l = Vec2.Dot(rel, h.Right);
            // beside it, or catching it up
            return l > 1.5 && l < 5.5 && (f > -8 && f < 25 || f >= 25 && f < 90 && speed > v.Speed + 1.5);
        });
        // Art. 6: drive in the right-hand lane; another lane only to overtake or to turn left (Art. 35) — or, in town,
        // when the right-hand lane is queuing. On the motorway that is the whole story.
        bool motorway = e.Zone == Zone.Motorway;
        bool turningLeft = !motorway && (Player.Signal == -1 || NextTurnIsLeft());
        bool queueRight = !motorway && Vehicles.Any(v =>
        {
            if (Vec2.Dot(v.Heading, h) < 0.8 || v.Speed > 4) return false;
            var rel = v.Pos - Player.Pos;
            double f = Vec2.Dot(rel, h), l = Vec2.Dot(rel, h.Right);
            return f > -5 && f < 60 && l > 1.5 && l < 5.5;
        });
        if (left && speed > 8 && !overtaking && !turningLeft && !queueRight)
        {
            _leftLaneTime += dt;
            if (_leftLaneTime > (motorway ? 9 : 15))
            {
                _leftLaneTime = -20;
                Fault("keep-right", Severity.Minor, "Stayed in the left lane",
                    motorway ? "On the motorway, keep to the right-hand lane. Use the left lane only to overtake, then move back."
                             : "Where a road has several lanes in your direction, drive in the right-hand one; use the left lane to overtake or to get ready to turn left.",
                    "sharing", 25);
            }
        }
        else if (!left) _leftLaneTime = Math.Max(0, _leftLaneTime - dt);
    }

    // ------------------------------------------------------------------ overtaking

    private void CheckOvertaking(double speed)
    {
        if (Nav.Edge < 0) return;
        var e = City.Edges[Nav.Edge];
        var h = Player.Heading;
        bool multi = e.Zone == Zone.Motorway || e.Lanes >= 2;
        bool twoWay = e.OneWay == 0 && !multi;
        double boundary = e.BusLane ? e.DriveOff - City.LaneWidth / 2 : multi ? e.LaneOff - City.LaneWidth / 2 : 0.6;
        // Pulling out (into the opposite lane, or the left lane of the motorway).
        if (Nav.InNode < 0 && Nav.LatOwn < boundary && _pullOutAt < 0)
        {
            _pullOutAt = Time;
            _pullOutSignalled = Time - _signalLeftAt < 4;
            JudgePullOut(e);
        }
        else if (Nav.LatOwn > boundary + 0.6) _pullOutAt = -99;

        if (Nav.InNode >= 0) { _aheadSide.Clear(); _alongsideGap.Clear(); return; }
        foreach (var v in Vehicles)
        {
            if (IsObstacle(v) || Vec2.Dot(v.Heading, h) < 0.8 || Vec2.Dist(v.Pos, Player.Pos) > 40) { _aheadSide.Remove(v.Id); continue; }
            var rel = v.Pos - Player.Pos;
            double f = Vec2.Dot(rel, h), l = Vec2.Dot(rel, h.Right);
            double clear = (v.Length + Player.Length) / 2;
            if (f > clear) { _aheadSide[v.Id] = l; continue; }
            if (f >= -clear && _aheadSide.ContainsKey(v.Id)) { JudgeAlongside(v, l); continue; }
            if (f < -clear && _aheadSide.TryGetValue(v.Id, out var lWas))
            {
                _aheadSide.Remove(v.Id);
                if (Math.Abs(l) < 1.5) continue;
                if (l < 0 && e.Zone == Zone.Motorway)
                    Fault("undertake", Severity.Serious, "Overtook on the right",
                        "Overtaking is done on the LEFT. Passing a vehicle on its right (from the inside lane) is forbidden and dangerous.", "sharing", 20);
                else if (l > 0)
                {
                    _justPassed = v; _passedAt = Time;
                    bool broke = JudgePassed(v, twoWay);
                    if (_pullOutAt > 0 && !_pullOutSignalled)
                        Fault("overtake-signal", Severity.Minor, "Overtook without signalling",
                            "Before pulling out to overtake, check your mirrors and indicate LEFT; indicate right before moving back in.", "sharing", 10);
                    else if ((twoWay || multi) && !broke)
                        Pass("overtake", "Overtook correctly", v.Slow
                            ? "You overtook the slow vehicle where the line allowed it, signalling and with the opposite lane clear."
                            : "You overtook on the left, signalling, and moved back when it was safe.", "sharing");
                }
            }
        }
        // Moving back in too soon after overtaking.
        if (_justPassed != null && Time - _passedAt < 6 && Nav.LatOwn > boundary + 0.8)
        {
            var rel = _justPassed.Pos - Player.Pos;
            double behind = -Vec2.Dot(rel, h) - (_justPassed.Length + Player.Length) / 2;
            if (behind < Math.Max(4, speed * 0.6) && _justPassed.Speed > 1)
                Fault("cut-in", Severity.Minor, "Moved back in too close",
                    "After overtaking, only move back to the right when you can see the overtaken vehicle in your interior mirror.", "sharing", 15);
            _justPassed = null;
        }
    }

    // ------------------------------------------------------------------ animals

    private void CheckAnimals(double speed)
    {
        Pedestrian? nearest = null; double best = double.MaxValue;
        foreach (var p in Pedestrians)
        {
            if (!p.Animal || p.State == PedState.Done) continue;
            double d = Vec2.Dist(p.Pos, Player.Pos);
            if (d < best) { best = d; nearest = p; }
        }
        if (nearest == null) return;
        if (_horn && best < 45)
            Fault("horn", Severity.Minor, "Used the horn near animals",
                "Never sound the horn close to animals: a frightened herd scatters across the road. Slow down and wait.", "vulnerable", 20);
        var rel = nearest.Pos - Player.Pos;
        if (best < 22 && Vec2.Dot(rel, Player.Heading) > 0 && MathUtil.Kmh(speed) > 30)
            Fault("animals", Severity.Serious, $"Did not slow down for the animals ({MathUtil.Kmh(speed):0} km/h)",
                "Animals on or beside the road can move at any moment. Slow right down and be ready to stop.", "vulnerable", 15);
    }
}
