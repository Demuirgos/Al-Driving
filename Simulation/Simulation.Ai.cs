namespace ElDriving.Sim;

public sealed partial class Simulation
{
    // ------------------------------------------------------------------ approach helpers

    private bool InBox(Vec2 p, Node n, double pad = 1.0)
        => !n.Crossing && (n.Roundabout ? Vec2.Dist(p, n.Pos) <= n.Box + pad
                        : n.Hull != null ? City.InHull(n.Hull, p, pad)
                        : Math.Abs(p.X - n.Pos.X) <= n.Box + pad && Math.Abs(p.Y - n.Pos.Y) <= n.Box + pad);

    /// <summary>One of them is on the bridge, the other underneath: they cannot meet.</summary>
    private bool Apart(IRoadUser a, IRoadUser b)
    {
        if (Math.Abs(Vec2.Dot(Way(a), Way(b))) > 0.5) return false;
        var mid = (a.Pos + b.Pos) * 0.5;
        var n = City.NodeAt((int)Math.Round(mid.X / City.Block), (int)Math.Round(mid.Y / City.Block));
        return n.Crossing && Math.Abs(mid.X - n.Pos.X) < City.Block / 2 && Math.Abs(mid.Y - n.Pos.Y) < City.Block / 2;
        Vec2 Way(IRoadUser u) => u is PlayerCar && City.LearnerAlongX is { } x ? (x ? new Vec2(1, 0) : new Vec2(0, 1)) : u.Heading;
    }

    /// <summary>
    /// Nobody already on the roundabout is coming round towards our entry point (they have priority:
    /// the give-way signs at every entry). Upstream means a larger angle, since the ring runs towards decreasing angles.
    /// </summary>
    private bool RingClear(IRoadUser self, Node node, Vec2 entry, double ahead = 1.7)
    {
        double thE = (entry - node.Pos).Angle;
        // On a large ring the same gap in metres is a smaller angle.
        double scale = Math.Min(1, City.RingLane * 1.25 / City.RingLaneOf(node));
        ahead *= scale;
        foreach (var u in MovingUsers())
        {
            if (ReferenceEquals(u, self)) continue;
            double r = Vec2.Dist(u.Pos, node.Pos);
            if (r < City.RingInOf(node) - 0.5 || r > City.RingOutOf(node) + 0.5) continue;
            if (Vec2.Dot(u.Heading, City.RingTangent(node, u.Pos)) < 0.2 && u.Speed > 0.5) continue; // leaving the ring
            double up = MathUtil.WrapAngle((u.Pos - node.Pos).Angle - thE);
            if (up > -0.4 * scale && up < ahead && (u.Speed > 0.5 || up < 0.5 * scale)) return false;
        }
        return true;
    }

    /// <summary>Who is coming the other way through a single-lane section, and may we go in.</summary>
    private bool NarrowClear(IRoadUser self, Edge e, int fromNode, bool priority)
    {
        var a = City.Nodes[fromNode];
        var dir = (City.Nodes[e.Other(fromNode)].Pos - a.Pos).Normalized;
        double n0 = fromNode == e.A ? e.Narrow0 : e.Length - e.Narrow1;
        double n1 = fromNode == e.A ? e.Narrow1 : e.Length - e.Narrow0;
        foreach (var u in MovingUsers())
        {
            if (ReferenceEquals(u, self) || Vec2.Dot(u.Heading, dir) > -0.5) continue;
            var rel = u.Pos - a.Pos;
            double s = Vec2.Dot(rel, dir), lat = Vec2.Dot(rel, dir.Right);
            if (Math.Abs(lat) > e.Half + 1.5 || s < n0 - 3 || s > e.Length + 2) continue;
            double toTheirEntry = s - u.Length / 2 - n1;   // their front bumper to their end of the section
            // The road narrows over 12 m before the section proper: anyone in that taper is committed.
            if (toTheirEntry <= 11) return false;
            // Without priority: wait for anyone coming up to the section (a slow cart counts too).
            if (!priority && (toTheirEntry < 45 || (toTheirEntry < 75 && u.Speed > 8))) return false;
            if (priority && toTheirEntry < 18 && u.Speed > 0.8 && u.Speed * u.Speed / 3 > toTheirEntry - 11) return false; // coming in too fast to stop before it
        }
        return true;
    }

    /// <summary>Diagnostics for headless tests: what a vehicle is waiting for.</summary>
    public string DebugWhy(Vehicle v)
    {
        var (lead, gap) = FindLead(v, 50);
        string l = lead == null ? "none" : $"{(lead is Vehicle lv ? lv.Kind + "#" + lv.Id : lead.GetType().Name)} gap={gap:0.0} dot={Vec2.Dot(lead.Heading, v.Heading):0.0} lv={lead.Speed:0.0}";
        string n = "";
        foreach (var nw in v.Path.Narrows)
        {
            double toEnter = nw.EnterS - (v.S + v.Length / 2);
            if (toEnter < -0.5 || toEnter > 60) continue;
            n = $" narrow(e{nw.Edge} prio={nw.Priority} toEnter={toEnter:0.0} clear={NarrowClear(v, City.Edges[nw.Edge], nw.FromNode, nw.Priority)})";
            break;
        }
        foreach (var nw in v.Path.Narrows) if (v.S > nw.EnterS && v.S < nw.ExitS) n += $" INSIDE e{nw.Edge}";
        return $"id={v.Id} hdg=({v.Heading.X:0.0},{v.Heading.Y:0.0}) lead={l}{n} done={v.Done}";
    }

    /// <summary>Distance to the next junction that actually matters (not a bend or a straight pass-through).</summary>
    private double NextJunctionDist(Vehicle v)
    {
        foreach (var st in v.Path.Stops)
        {
            if (st.BoxS < v.S - 0.5) continue;
            var n = City.Nodes[st.Node];
            if (n.Degree >= 3 || n.Roundabout || Vec2.Dot(st.DirIn, st.DirOut) < 0.9) return st.BoxS - v.S;
        }
        return 999;
    }

    private static double ZoneCruise(Zone z) => z switch { Zone.Motorway => 33, Zone.Rural => 26, Zone.Mountain => 14, _ => 12.5 };

    public static Func<Edge, bool> AllowedFor(VehicleKind k) => k switch
    {
        VehicleKind.Taxi => e => e.Zone == Zone.City,
        VehicleKind.Tractor or VehicleKind.Cart => e => e.Zone is Zone.Rural or Zone.Mountain && !e.Slip,
        VehicleKind.Scooter => e => e.Zone != Zone.Motorway && !e.Slip,
        VehicleKind.Bicycle => e => e.CycleLane || e.Zone == Zone.City && !e.Slip && e.Lanes < 2 && !e.HasNarrow,
        _ => _ => true
    };

    /// <summary>Which node a road user is about to enter, from which direction and how far it is.</summary>
    private bool TryApproach(IRoadUser u, out int node, out Vec2 dirIn, out double dist)
    {
        node = -1; dirIn = default; dist = 0;
        if (u is PlayerCar)
        {
            if (Nav.InNode >= 0 || Nav.Edge < 0 || Nav.Surface != Surface.Road || Player.Speed < -0.1) return false;
            node = Nav.Toward; dirIn = Nav.TravelDir; dist = Nav.DistToBox - Player.Length / 2;
            return true;
        }
        if (u is Vehicle v && v.Kind != VehicleKind.Parked)
        {
            var st = v.Path.NextStop(v.S);
            if (st == null || v.S + v.Length / 2 > st.BoxS + 1) return false;
            node = st.Node; dirIn = st.DirIn; dist = st.BoxS - v.S - v.Length / 2;
            return true;
        }
        return false;
    }

    /// <summary>No road user with priority over us is about to arrive at the node.</summary>
    /// <param name="forcing">A pushy driver: only someone who could not brake in time stops them.</param>
    private bool ConflictsClear(IRoadUser self, Node node, Vec2 dirIn, bool forcing = false)
    {
        foreach (var u in MovingUsers())
        {
            if (ReferenceEquals(u, self)) continue;
            if (!TryApproach(u, out var n, out var d, out var dist) || n != node.Id) continue;
            if (d.SameDir(dirIn) || !City.HasPriorityOver(node, d, dirIn)) continue;
            double window = forcing ? u.Speed * u.Speed / 9 + 8 : 6 + u.Speed * 4;
            if (dist < window && (u.Speed > 0.5 || dist < 3)) return false;
        }
        return true;
    }

    /// <summary>Someone with priority is coming, but a pushy driver would still go: this is a forced way.</summary>
    private bool WouldForce(IRoadUser self, Node node, Vec2 dirIn)
        => !ConflictsClear(self, node, dirIn) && ConflictsClear(self, node, dirIn, forcing: true);

    /// <summary>Crossing traffic already moving towards the box (it has just had green): too late to sneak through.</summary>
    private bool CrossTrafficNear(IRoadUser self, Node node, Vec2 dirIn)
    {
        foreach (var u in MovingUsers())
        {
            if (ReferenceEquals(u, self)) continue;
            if (!TryApproach(u, out var n, out var d, out var dist) || n != node.Id) continue;
            if (Math.Abs(Vec2.Dot(d, dirIn)) > 0.5) continue;
            if (dist < 12 + u.Speed * 2.5) return true;
        }
        return false;
    }

    /// <summary>
    /// Does a driver with this habit break the rule at this junction? Decided once per junction, so the
    /// driver does not hesitate (brake, then go, then brake again).
    /// </summary>
    private bool Breaks(Vehicle v, Habit h, int node)
    {
        if ((v.Habits & h) == 0) return false;
        if (v.DecidedNode != node)
        {
            v.DecidedNode = node;
            v.DecidedBreak = _rng.NextDouble() < 0.65;
        }
        return v.DecidedBreak;
    }

    /// <summary>
    /// Turning left: oncoming traffic going straight on or turning right has priority. Only moving traffic counts
    /// (two cars waiting opposite each other to turn left would otherwise wait for ever).
    /// </summary>
    private bool OncomingClearForTurn(IRoadUser self, Node node, Vec2 dirIn)
    {
        foreach (var u in MovingUsers())
        {
            if (ReferenceEquals(u, self) || u.Speed < 0.5) continue;
            if (InBox(u.Pos, node) && Vec2.Dot(u.Heading, dirIn) < -0.7) return false;
            if (!TryApproach(u, out var n, out var d, out var dist) || n != node.Id) continue;
            if (Vec2.Dot(d, dirIn) > -0.9) continue;
            // They will stop at their own red light.
            if (City.ControlFor(node, d) == ApproachControl.Light && City.LightFor(node, d, Time) == LightColor.Red && dist > 3) continue;
            if (dist < 8 + u.Speed * 3.5) return false;
        }
        return true;
    }

    private bool BoxClear(IRoadUser self, Node node, Vec2 dirIn, bool straight)
    {
        foreach (var u in MovingUsers())
        {
            if (ReferenceEquals(u, self) || !InBox(u.Pos, node)) continue;
            double dot = Vec2.Dot(u.Heading, dirIn);
            if (straight && Math.Abs(dot) > 0.9) continue; // parallel traffic does not cross our path
            return false;
        }
        return true;
    }

    private bool SirenApproaching(Node node, Vec2 dirIn, bool straight)
    {
        foreach (var o in Vehicles)
        {
            if (!o.Siren || o.Done || o.Speed < 1) continue;
            double dot = Vec2.Dot(o.Heading, dirIn);
            if (dot > 0.7) continue;                  // behind us: get out of its way instead
            if (dot < -0.7 && straight) continue;     // coming straight at us on its own side
            var rel = node.Pos - o.Pos;
            double d = rel.Length;
            if (InBox(o.Pos, node)) return true;
            if (d < node.Box + 35 && Vec2.Dot(rel, o.Heading) > 0) return true;
        }
        return false;
    }

    private bool CanGo(Vehicle v, PathStop stop, double distStop)
    {
        if (IsPilot(v) && Plan.IgnorePriority) return true;
        var node = City.Nodes[stop.Node];
        if (node.Crossing) return true;   // nobody crosses our path on this level
        bool straight = Vec2.Dot(stop.DirIn, stop.DirOut) > 0.9;
        if (node.Roundabout)
            return RingClear(v, node, City.RingEntry(node, stop.DirIn, City.Edges[stop.EdgeIn].LaneOffsetFor), v.Siren ? 0.8 : 1.7);
        if (v.Siren) return BoxClear(v, node, stop.DirIn, straight);
        if (SirenApproaching(node, stop.DirIn, straight)) return false;   // hold back for an ambulance crossing our path
        var ctrl = City.ControlFor(node, stop.DirIn);
        bool leftTurn = Vec2.Dot(stop.DirIn, stop.DirOut) < 0.5 && Vec2.Cross(stop.DirIn, stop.DirOut) < 0;
        if (leftTurn && ctrl != ApproachControl.Free && v.WaitTime < 30 && !OncomingClearForTurn(v, node, stop.DirIn)) return false;
        switch (ctrl)
        {
            case ApproachControl.Free:
                return true;
            case ApproachControl.Light:
                var c = City.LightFor(node, stop.DirIn, Time);
                if (c == LightColor.Red)
                {
                    // Scenario red-runner, or a driver who "just makes it" in the first moments of red.
                    bool forced = v.ForceRunRedNode == node.Id;
                    bool runs = forced || (Breaks(v, Habit.RunsRed, node.Id) && v.Speed > 5 && distStop < v.Speed * 1.3
                                           && City.RedFor(node, stop.DirIn, Time) < 2.0);
                    if (!runs || !BoxClear(v, node, stop.DirIn, straight)) return false;
                    if (!forced && CrossTrafficNear(v, node, stop.DirIn)) return false;
                    if (distStop < 1.0) NoteMistake(v, MistakeKind.RedLight, node.Id);
                    return true;
                }
                if (c == LightColor.Amber && distStop > 3.5 && !(Breaks(v, Habit.RunsRed, node.Id) && v.Speed > 4)) return false;
                return BoxClear(v, node, stop.DirIn, straight);
            case ApproachControl.Stop:
                if (v.StopDoneNode != node.Id)
                {
                    if (distStop < 1.5 && v.Speed < 0.2 && v.StoppedTime > 0.9) v.StopDoneNode = node.Id;
                    // A rolling stop: slows right down at the line but never actually stops.
                    else if (distStop < 2.5 && v.Speed < 2.5 && Breaks(v, Habit.RollingStop, node.Id))
                    {
                        v.StopDoneNode = node.Id;
                        NoteMistake(v, MistakeKind.RollingStop, node.Id);
                    }
                    else return false;
                }
                goto case ApproachControl.Yield;
            case ApproachControl.Yield:
                if (!BoxClear(v, node, stop.DirIn, straight)) return false;
                if (ConflictsClear(v, node, stop.DirIn)) return true;
                if (distStop < 3 && Breaks(v, Habit.ForcesWay, node.Id) && WouldForce(v, node, stop.DirIn))
                {
                    NoteMistake(v, MistakeKind.ForcedWay, node.Id);
                    return true;
                }
                return false;
            case ApproachControl.PriorityRight:
                if (BoxClear(v, node, stop.DirIn, straight) && v.WaitNode == node.Id && v.WaitTime > 4.5) return true; // deadlock breaker
                if (!BoxClear(v, node, stop.DirIn, straight)) return false;
                if (ConflictsClear(v, node, stop.DirIn)) return true;
                if (distStop < 3 && Breaks(v, Habit.ForcesWay, node.Id) && WouldForce(v, node, stop.DirIn))
                {
                    NoteMistake(v, MistakeKind.ForcedWay, node.Id);
                    return true;
                }
                return false;
            case ApproachControl.Major:
                return BoxClear(v, node, stop.DirIn, straight);
        }
        return true;
    }

    private readonly Vec2[] _probe = new Vec2[64];
    private readonly double[] _probeAlong = new double[64];

    /// <summary>
    /// Nearest road user on this vehicle's own path ahead (follows curves through junctions),
    /// returning the bumper-to-bumper gap.
    /// </summary>
    private (IRoadUser? lead, double gap) FindLead(Vehicle v, double range, IRoadUser? ignore = null)
    {
        // Probes every 2 m close by, every 3 m further out (fast roads need a long look ahead).
        int count = 0;
        double front = v.Length / 2;
        for (double rel = 0; rel < range && count < _probe.Length; rel += rel < 30 ? 2.0 : 3.0)
        {
            var (p, d) = v.Path.Sample(v.S + front + rel);
            // Where we will be laterally by then: a lane change in progress moves at most ~0.55 m per metre.
            double lat = v.Lateral + MathUtil.Clamp(v.LateralTarget - v.Lateral, -0.55 * rel, 0.55 * rel);
            _probe[count] = p + d.Right * lat;
            _probeAlong[count++] = rel;
        }
        IRoadUser? best = null; double bestGap = double.MaxValue;
        void Check(IRoadUser u)
        {
            if (Vec2.Dist(u.Pos, v.Pos) > range + 10) return;
            // Other user approximated by three circles along its heading.
            double ur = u.Width / 2, half = Math.Max(0, u.Length / 2 - ur);
            double reach = ur + v.Width / 2 + 0.2;
            var uh = u.Heading;
            for (int k = 0; k < count; k++)
            {
                double along = _probeAlong[k];
                if (along > bestGap) return;
                var pk = _probe[k];
                for (int c = -1; c <= 1; c++)
                {
                    var center = u.Pos + uh * (c * half);
                    if (Vec2.Dist(center, pk) < reach)
                    {
                        if (Apart(u, v)) return;
                        // Crossing traffic that will be out of the way before we get there is not a reason to brake.
                        if (Math.Abs(Vec2.Dot(uh, v.Heading)) < 0.5 && u.Speed > 1.0)
                        {
                            double clearT = (reach + u.Length / 2) / u.Speed;
                            double reachT = along / Math.Max(v.Speed, 1.0);
                            if (clearT < 0.7 * reachT) return;
                        }
                        double gap = Math.Max(0, along - 1.0);
                        if (gap < bestGap) { bestGap = gap; best = u; }
                        return;
                    }
                }
            }
        }
        if (!ReferenceEquals(ignore, Player) && !IsPilot(v)) Check(Player);
        foreach (var o in Vehicles) if (!ReferenceEquals(o, v) && !ReferenceEquals(o, ignore)) Check(o);
        foreach (var p in Pedestrians) if (p.State == PedState.Crossing) Check(p);
        return (best, bestGap);
    }

    /// <summary>The opposite lane ahead is free of oncoming traffic for <paramref name="range"/> metres.</summary>
    /// <param name="horizon">Seconds the manoeuvre takes: faster oncoming traffic must be that much further away.</param>
    private bool OncomingClear(IRoadUser self, double range, double horizon = 0)
    {
        var h = self.Heading; var r = h.Right;
        foreach (var u in MovingUsers())
        {
            if (ReferenceEquals(u, self) || Vec2.Dot(u.Heading, h) > -0.5) continue;
            var rel = u.Pos - self.Pos;
            double fwd = Vec2.Dot(rel, h);
            if (fwd < -3 || fwd > range + u.Speed * horizon) continue;
            double lat = Vec2.Dot(rel, r);
            if (lat < -7 || lat > 1.2) continue;
            return false;
        }
        return true;
    }

    // ------------------------------------------------------------------ vehicle behaviour

    /// <summary>
    /// Everybody moves every frame, but drivers look around and decide only as often as it shows: about 20 times a second
    /// close to the learner, a few times a second in the distance. In between they hold their speed and follow their path.
    /// </summary>
    private void UpdateVehicles(double dt)
    {
        foreach (var v in Vehicles)
        {
            v.Owed += dt;
            if (Situation == null && !v.IsScenario && v.Kind != VehicleKind.Parked && !v.Stationed)
            {
                double d = Vec2.Dist(v.Pos, Player.Pos), every = d < 45 ? 0.045 : d < 110 ? 0.12 : 0.28;
                if (v.Owed < every && v.S + v.Speed * dt < v.Path.Length - 1) { Coast(v, dt); continue; }
            }
            double think = v.Owed;
            v.Owed = 0;
            _blindToPlayer = v.IsScenario && TripMistake;
            UpdateVehicle(v, think, dt);
            _blindToPlayer = false;
        }
        if (City.Directed != null) foreach (var v in Vehicles) StepRound(v);
    }

    private static void Coast(Vehicle v, double dt)
    {
        v.S += v.Speed * dt;
        v.Lateral += v.LatVel * dt;
        v.Place(dt);
    }

    /// <param name="dt">Time since this driver last decided something.</param>
    /// <param name="move">The part of it the vehicle has not moved yet (this frame).</param>
    private void UpdateVehicle(Vehicle v, double dt, double move)
    {
        if (v.Stationed) return;   // UpdateCheckpoint sends it home
        if (v.Kind == VehicleKind.Parked)
        {
            v.Place();
            if (v.IsScenario && Vec2.Dist(v.Pos, Player.Pos) > 140) v.Done = true;
            return;
        }

        // Ambient traffic lives around the player: far away, it quietly leaves (and is replaced nearer).
        if (!v.IsScenario && Vec2.Dist(v.Pos, Player.Pos) > 330) { v.Done = true; return; }

        // Hit by the learner: pull up, hazards on, and stay put for a while (others go round).
        if (v.StruckTimer > 0)
        {
            v.StruckTimer -= dt;
            if (!v.Hazard) { v.Hazard = true; v.StruckHazard = true; }
            v.Acc = Math.Min(v.Acc, -4);
            v.Speed = Math.Max(0, v.Speed - 6 * dt);
            v.Braking = true;
            v.Signal = 0;
            if (v.Speed < 0.2) v.StoppedTime += dt;
            if (v.StruckTimer <= 0 && v.StruckHazard) { v.Hazard = false; v.StruckHazard = false; }
            v.Lights = Darkness > 0.35 || Visibility < 600;
            v.S += v.Speed * move;
            v.Place(move);
            return;
        }

        double target = v.Cruise;
        var span = v.Path.SpanAt(v.S);
        Edge? spanEdge = span == null ? null : City.Edges[span.Edge];
        if (spanEdge != null)
        {
            double lim = MathUtil.Ms(spanEdge.SpeedLimit);
            target = Math.Min(target, v.Siren ? lim * 1.25 : Math.Min(lim * v.SpeedFactor, (spanEdge.Express ? 20 : ZoneCruise(spanEdge.Zone)) * v.CruiseFactor));
            if (!v.Siren) target = AiWeatherSpeed(v, target);
            if (spanEdge.Zone == Zone.Mountain || spanEdge.Zone == Zone.Rural)
            {
                double grade = City.GradeAt(v.Pos, v.Heading);
                if (v.Heavy && grade > 0.03) target = Math.Min(target, 6.5);      // lorries crawl uphill
                else if (v.Heavy && grade < -0.03) target = Math.Min(target, 9);   // and come down in a low gear
                else if (grade > 0.03) target *= 0.85;
            }
        }
        if (IsPilot(v)) target = PilotTarget(v, target);
        if (v.Kind == VehicleKind.Police) target = PatrolTarget(v, target);
        // Everybody is on their best behaviour past a checkpoint.
        else if (_checkpoint is { } post && Vec2.Dist(v.Pos, post.Pos) < 60) target *= 0.8;

        // Rendezvous with the player (scenario cars): adjust speed so both arrive together.
        if (v.RendezvousNode >= 0)
        {
            var st = v.Path.NextStop(v.S);
            if (st == null || st.Node != v.RendezvousNode || Nav.Toward != v.RendezvousNode || Nav.InNode >= 0)
                v.RendezvousNode = -1;
            else
            {
                double distV = st.BoxS - v.S;
                double distP = Math.Max(0, Nav.DistToBox);
                if (distV > 9 && distP > 5)
                {
                    double etaP = distP / Math.Max(Player.Speed, 3.5) - v.RendezvousLead;
                    target = MathUtil.Clamp(distV / Math.Max(etaP, 0.3), 2.5, v.RendezvousLead > 0 ? 16 : 14);
                }
                else v.RendezvousNode = -1;
            }
        }
        else if (!double.IsNaN(v.RendezvousS))
        {
            double distV = v.RendezvousS - v.S;
            if (distV < 6) v.RendezvousS = double.NaN;
            else
            {
                double distP = PlayerDistanceTo(_meetPoint);
                double etaP = distP / Math.Max(Player.Speed, 3.5);
                target = MathUtil.Clamp(distV / Math.Max(etaP, 0.3), 2.5, 12);
            }
        }

        double leadRange = Math.Max(50, v.Speed * 3.6 + 16);
        var (lead, gap) = FindLead(v, leadRange);
        if (IsPilot(v) && (Plan.IgnoreTraffic && lead is Vehicle || Plan.IgnorePeople && lead is Pedestrian)) (lead, gap) = (null, double.MaxValue);
        // Two vehicles nose to nose where their paths merge, each waiting for the other: the one further ahead goes first.
        if (lead is Vehicle mw && mw.LeadId == v.Id && v.StoppedTime > 5 && mw.StoppedTime > 5)
        {
            double vAhead = Vec2.Dot(v.Pos - mw.Pos, mw.Heading), wAhead = Vec2.Dot(mw.Pos - v.Pos, v.Heading);
            if (vAhead > wAhead + 0.3 || (Math.Abs(vAhead - wAhead) <= 0.3 && v.Id < mw.Id))
                (lead, gap) = FindLead(v, leadRange, mw);
        }
        v.LeadId = lead is Vehicle lvv ? lvv.Id : lead is PlayerCar ? 0 : -1;

        // Intersections.
        v.Signal = 0;
        double stopGap = double.MaxValue;     // gap to a stop line we may not cross (a virtual stationary obstacle)
        // Turns: corner at a speed the radius allows (lateral acceleration ~2.2-3 m/s²), braking gently before.
        double aLat = 2.2 + v.Aggression * 0.8;
        double turnDecel = 0;
        PathStop? inside = null;
        foreach (var st in v.Path.Stops) if (v.S >= st.TurnStartS - 0.5 && v.S <= st.ExitS) { inside = st; break; }
        if (inside != null && inside.Roundabout)
        {
            target = Math.Min(target, Math.Sqrt(aLat * inside.Radius));
            if (inside.ExitS - v.S < 12) v.Signal = 1;   // indicate right before leaving the roundabout
        }
        else if (inside != null && Vec2.Dot(inside.DirIn, inside.DirOut) < 0.5)
        {
            target = Math.Min(target, Math.Sqrt(aLat * inside.Radius));
            v.Signal = Vec2.Cross(inside.DirIn, inside.DirOut) > 0 ? 1 : -1;
        }
        // Bends along the way: ease off early so the sideways pull stays comfortable, then carry the speed through.
        {
            double look = Math.Min(110, 10 + v.Speed * v.Speed / (2 * 1.5));
            for (double d = 0; d <= look; d += 7)
            {
                double s = v.S + d;
                if (s > v.Path.Length - 3) break;
                double k = CurvatureAt(v.Path, s);
                if (k < 0.0035) continue;
                double vBend = Math.Sqrt(aLat / k);
                target = Math.Min(target, Math.Sqrt(vBend * vBend + 2 * 1.5 * Math.Max(0, d - 3)));
            }
        }
        if (IsPilot(v) && !double.IsNaN(Plan.SpeedSet) && Time >= Plan.HoldUntil) target = Plan.SpeedSet;   // told to keep its speed, bends or not
        var stop = v.Path.NextStop(v.S);
        double distBox = stop == null ? 999 : stop.BoxS - v.S;
        if ((v.Habits & Habit.Erratic) != 0) target = UpdateErratic(v, dt, target, distBox);
        // Headlights from dusk; some erratic drivers forget them.
        // A cart has no headlights: at most a lamp or a reflector at the back.
        v.Lights = (Darkness > 0.35 || Visibility < 600) && !((v.Habits & Habit.Erratic) != 0 && v.Id % 3 == 0) && v.Kind != VehicleKind.Cart;
        if (v.KnockYaw != 0) { v.KnockYaw *= Math.Max(0, 1 - dt * 0.6); if (Math.Abs(v.KnockYaw) < 0.005) v.KnockYaw = 0; }
        if (stop != null)
        {
            bool turning = Vec2.Dot(stop.DirIn, stop.DirOut) < 0.5 || stop.Roundabout;
            if (turning)
            {
                if (distBox < 35 && !stop.Roundabout) v.Signal = Vec2.Cross(stop.DirIn, stop.DirOut) > 0 ? 1 : -1;
                double vTurn = Math.Sqrt(aLat * stop.Radius);
                double toTurn = Math.Max(0, stop.TurnStartS - v.S - v.Length * 0.3);
                target = Math.Min(target, Math.Sqrt(vTurn * vTurn + 2 * 1.4 * toTurn));
                // Brake for the corner in time: the deceleration that reaches the turn speed at the turn.
                if (v.Speed > vTurn) turnDecel = (v.Speed * v.Speed - vTurn * vTurn) / (2 * Math.Max(0.5, toTurn));
            }
            if (v.S + v.Length / 2 < stop.StopS + 0.3)
            {
                double distStop = stop.StopS - v.S - v.Length / 2;
                if (distStop < Math.Max(35, v.Speed * v.Speed / 5 + 12) && (!CanGo(v, stop, distStop) || !(ExitClear(v, stop, lead, gap) || IsPilot(v) && Plan.IgnorePriority)))
                    stopGap = Math.Max(0, distStop - 0.4);
                if (v.Speed < 0.3 && distStop < 4)
                {
                    if (v.WaitNode != stop.Node) { v.WaitNode = stop.Node; v.WaitTime = 0; }
                    v.WaitTime += dt;
                }
            }
        }

        // Single-lane sections: wait at the wide part for oncoming traffic that has priority (or is already in it).
        foreach (var nw in v.Path.Narrows)
        {
            double toEnter = nw.EnterS - (v.S + v.Length / 2);
            if (toEnter < -0.5 || toEnter > 60) continue;
            // Wait before the taper (it starts 12 m out), where the full-width road leaves room for whoever comes out.
            // Past that point stopping would plug the section, so carry on.
            if (toEnter < 11.5 || IsPilot(v) && Plan.IgnorePriority) break;
            if (!NarrowClear(v, City.Edges[nw.Edge], nw.FromNode, nw.Priority))
                stopGap = Math.Min(stopGap, Math.Max(0, toEnter - 13));
            break;
        }

        // A level crossing with its lights flashing, or a tram coming.
        if (v.Kind != VehicleKind.Parked) stopGap = Math.Min(stopGap, RailStopGap(v));

        // Car ahead.
        double leadGap = double.MaxValue, leadSpeed = 0, leadS0 = v.MinGap;
        if (lead != null)
        {
            leadGap = gap;
            leadSpeed = lead.Speed * Math.Max(0, Vec2.Dot(lead.Heading, v.Heading));
            // Stop well back from something that will not move, leaving room to pull out round it.
            if (lead is Vehicle ob && IsObstacle(ob)) leadS0 = Math.Max(v.MinGap, 5.0);
            // Someone coming at us on our side (passing an obstacle): stop well short so they can tuck back in.
            if (v.Bypass == null && Vec2.Dot(lead.Heading, v.Heading) < -0.5) leadS0 = Math.Max(leadS0, 9.0);

            // Go around a parked obstacle or a taxi stopped with its hazards on (or overtake, for emergency vehicles)
            // when the opposite lane is clear. Assertive drivers decide sooner.
            if (v.Bypass == null && distBox > 18 && lead is not Pedestrian && (!IsPilot(v) || Plan.MayPass))
            {
                bool parkedAhead = lead is Vehicle lv && IsObstacle(lv) && gap < 10 && v.Speed < 1.5
                                   && (lv.Kind == VehicleKind.Parked || lv.PulloverTimer > 2.5 - v.Aggression * 2);
                bool emergencyPass = v.Siren && gap < 22 && NextJunctionDist(v) > 40
                                     && !v.Path.Narrows.Any(nw => nw.ExitS > v.S - 5 && nw.EnterS < v.S + 90);
                if ((parkedAhead || emergencyPass) && OncomingClear(v, v.Siren ? 60 : 55, v.Heavy ? 7 : 5) && (v.Siren || RoomBeyond(v, lead)))
                {
                    v.Bypass = lead;
                    // Into the opposite lane on a two-way street; just far enough left on a one-way street (parked cars on both kerbs).
                    v.LateralTarget = BypassLateral(v);
                }
                // Overtake a slower vehicle: on the motorway by the left lane; on a country road only where the line
                // is broken, well before a junction, with the opposite lane clear for a long way.
                else if (spanEdge != null && Vec2.Dot(lead.Heading, v.Heading) > 0.9 && gap < 32 && !(lead is Vehicle lw && IsObstacle(lw))
                         && lead.Speed < target - 3 && !v.Heavy && !v.Slow)
                {
                    bool cutsIn = (v.Habits & Habit.CutsIn) != 0;
                    bool illegal = (v.Habits & Habit.IllegalOvertake) != 0;
                    if ((spanEdge.Zone == Zone.Motorway || spanEdge.Lanes >= 2) && !spanEdge.Slip && !spanEdge.BusLane && LeftLaneClear(v, cutsIn)
                        && NextJunctionDist(v) > (spanEdge.Zone == Zone.Motorway ? 140 : 55))
                    { v.Bypass = lead; v.LateralTarget = -City.LaneWidth; }
                    else if (spanEdge.Zone == Zone.Rural && !spanEdge.NoOvertake && !spanEdge.Slip && NextJunctionDist(v) > 110
                             && OncomingClear(v, 230) && v.Aggression > 0.25)
                    { v.Bypass = lead; v.LateralTarget = BypassLateral(v); }
                    // Overtaking across a continuous line: an impatient driver who only checks the next 150 m.
                    else if (illegal && spanEdge.Zone is Zone.Rural or Zone.Mountain && spanEdge.Lanes < 2 && !spanEdge.Slip
                             && !spanEdge.HasNarrow && NextJunctionDist(v) > 70 && OncomingClear(v, 150) && gap < 20)
                    {
                        v.Bypass = lead; v.LateralTarget = BypassLateral(v);
                        if (spanEdge.NoOvertake) NoteMistake(v, MistakeKind.IllegalOvertake, -1);
                    }
                }
            }
        }
        // Someone coming the other way is stopped across the centre line: edge towards the kerb and squeeze past.
        bool oncomingBlock = lead is not null and not Pedestrian && Vec2.Dot(lead.Heading, v.Heading) < -0.5 && gap < 12
                             && !(lead is Vehicle lv2 && IsObstacle(lv2));
        if (!v.Squeezing && oncomingBlock && v.StoppedTime > 2.5 && v.Bypass == null && double.IsNaN(v.PulloverS))
        {
            v.Squeezing = true;
            v.LateralTarget = KerbClear(v, 14) ? 0.9 : 0.45;   // as far as parked cars along the kerb allow
        }
        else if (v.Squeezing && !oncomingBlock && v.StoppedTime == 0 && gap > 15)
        {
            v.Squeezing = false;
            v.LateralTarget = 0;
        }

        if (v.Bypass != null)
        {
            if (v.LateralTarget < 0) v.LateralTarget = BypassLateral(v);   // the street may change under us
            var rel = v.Bypass.Pos - v.Pos;
            // Passed with room to spare; or, when held up, as soon as we are clear of it at all.
            double margin = v.StoppedTime > 2 ? 0.5 : 4;
            double ahead = Vec2.Dot(rel, v.Heading);
            bool passed = ahead < -(v.Length / 2 + v.Bypass.Length / 2 + margin);
            // Overtaking something that moves: give up (and move back) near a junction, when it pulls away,
            // when the road changes (end of the motorway) or when held up.
            bool moving = !v.Siren && !(v.Bypass is Vehicle bv && IsObstacle(bv));
            var spanNow = v.Path.SpanAt(v.S);
            Edge? eNow = spanNow == null ? null : City.Edges[spanNow.Edge];
            bool roadChanged = eNow != null && ((eNow.Zone == Zone.City && eNow.Lanes < 2) || eNow.Slip
                                                || (eNow.NoOvertake && (v.Habits & Habit.IllegalOvertake) == 0));
            bool twoLanes = eNow != null && (eNow.Lanes >= 2 || eNow.Zone == Zone.Motorway);
            bool abort = moving && (NextJunctionDist(v) < (twoLanes ? 25 : 45) || ahead > 45 || v.StoppedTime > 1.5 || roadChanged
                                    || (v.Bypass is Vehicle bd && bd.Done));
            // An ambulance held up out on the other side tucks back in rather than block everybody.
            if (v.Siren && v.StoppedTime > 3) abort = true;
            // At a junction an ambulance takes its normal line through the box whatever is beside it.
            bool cutIn = (v.Habits & Habit.CutsIn) != 0;
            // A driver who cuts in pulls back as soon as the nose is past, not once there is a proper gap.
            if (cutIn && moving && ahead < -(v.Length / 2 + v.Bypass.Length / 2 - 1.5) && !passed && LaneClearToReturn(v, tight: true))
            {
                if (ReferenceEquals(v.Bypass, Player)) NoteMistake(v, MistakeKind.CutIn, -1);
                v.Bypass = null;
                v.LateralTarget = 0;
            }
            else if ((passed || abort || (distBox < 8 && v.Siren)) && (LaneClearToReturn(v, cutIn) || (v.Siren && distBox < 8)))
            {
                v.Bypass = null;
                v.LateralTarget = 0;
            }
        }

        if (v.Kind == VehicleKind.Bicycle) { v.Bypass = null; v.Squeezing = false; v.LateralTarget = CycleLateral(v); }

        if (IsPilot(v))
        {
            PilotLateral(v);
            stopGap = Math.Min(stopGap, PilotStopGap(v));
        }

        // Emergency-braking test (scenario).
        switch (v.BrakeTest)
        {
            case BrakeTestState.Following:
                v.BrakeTimer += dt;
                var relP = v.Pos - Player.Pos;
                double behind = Vec2.Dot(relP, Player.Heading);
                if (distBox > 25 && ((behind > 0 && behind < 26 && Player.Speed > 5) || v.BrakeTimer > 9))
                {
                    v.BrakeTest = BrakeTestState.Braking;
                    _brakeTestStartGap = behind - v.Length;
                }
                break;
            case BrakeTestState.Braking:
                target = 0;
                if (v.Speed < 0.1) { v.BrakeTest = BrakeTestState.Holding; v.BrakeTimer = 0; }
                break;
            case BrakeTestState.Holding:
                target = 0;
                v.BrakeTimer += dt;
                if (v.BrakeTimer > 2.5) v.BrakeTest = BrakeTestState.Done;
                break;
        }

        // Taxis pull over to the kerb to pick someone up.
        // ...and some drivers simply stop in the lane with their hazards on (double parking).
        if (v.Kind == VehicleKind.Taxi || (v.Habits & Habit.DoubleParks) != 0)
            stopGap = Math.Min(stopGap, v.Grand ? GrandPullover(v, dt, distBox) : UpdatePullover(v, dt, distBox));
        if ((v.Habits & Habit.NoSignal) != 0) v.Signal = 0;
        // Speed bumps, toll plazas, carts turning off (Simulation.Roadside.cs).
        RoadsideAi(v, dt, ref target, ref stopGap);

        // Intelligent Driver Model: free-road term towards the target speed, plus interaction terms
        // for the vehicle ahead and for a stop line we may not cross.
        double acc = Idm(v, target, leadGap, leadSpeed, leadS0);
        if (stopGap < double.MaxValue) acc = Math.Min(acc, Idm(v, target, stopGap, 0, 0.4));
        if (turnDecel > 0.3 && !(IsPilot(v) && !double.IsNaN(Plan.SpeedSet))) acc = Math.Min(acc, -turnDecel * 1.15);
        if (v.BrakeTest == BrakeTestState.Braking) acc = -7;
        if (IsPilot(v) && Plan.BrakeNow > 0) acc = -Plan.BrakeNow;
        // Never closer than physics allows: hard braking if the gap is collapsing.
        double hardGap = Math.Min(leadGap - 1.2 + (IsPilot(v) ? leadSpeed * leadSpeed / 14 : 0), stopGap);   // (the learner's car may follow closely)
        if (hardGap < double.MaxValue / 2 && v.Speed > Math.Sqrt(2 * 7 * Math.Max(0, hardGap))) acc = Math.Min(acc, -8);
        if (v.Erratic == ErraticMode.PhantomBrake) acc = Math.Min(acc, -4.5);
        acc = MathUtil.Clamp(acc, -9, v.Erratic == ErraticMode.Surge ? 3.6 : v.Accel);

        // Reaction time: a stopped driver takes a moment before moving off.
        if (v.Speed < 0.2 && acc > 0)
        {
            v.HoldTimer += dt;
            if (v.HoldTimer < v.Reaction) acc = 0;
        }
        else if (v.Speed >= 0.2 || acc <= 0) v.HoldTimer = 0;

        // Smooth the pedal: acceleration changes at a limited rate (jerk), except in an emergency.
        double jerk = acc < v.Acc ? (acc < -5 ? 60 : 9) : 4;
        v.Acc += MathUtil.Clamp(acc - v.Acc, -jerk * dt, jerk * dt);
        if (v.Speed <= 0 && v.Acc < 0) v.Acc = Math.Max(v.Acc, acc > 0 ? 0 : -1);
        acc = v.Acc;
        v.Speed = Math.Max(0, v.Speed + acc * dt);
        v.Braking = acc < -0.8 || (v.Speed < 0.3 && (target < 0.5 || stopGap < 3 || leadGap < 4));
        if (v.Speed < 0.2) v.StoppedTime += dt; else v.StoppedTime = 0;
        // Safety valve: a vehicle jammed for a long time out of the player's sight quietly leaves.
        if (v.StoppedTime > 25 && Vec2.Dist(v.Pos, Player.Pos) > 80) { v.Done = true; return; }

        v.S += v.Speed * move;
        // Lateral moves are steered, not slid: their speed is limited by the forward speed.
        bool blockedReturn = v.StoppedTime > 2 && v.LateralTarget == 0 && v.Lateral < -1.0;
        // A lane change takes a few seconds and follows an S: the sideways speed builds up and dies away.
        double maxLatV = Math.Min(v.Siren ? 2.0 : 1.45 + 0.5 * v.Aggression, 0.55 * v.Speed + (blockedReturn ? 0.25 : 0.05));
        double wantLatV = MathUtil.Clamp((v.LateralTarget - v.Lateral) * 1.25, -maxLatV, maxLatV);
        // Never slide back across into someone who has drawn up alongside in the meantime.
        if (wantLatV > 0 && v.Lateral < -0.8 && !LaneClearToReturn(v, tight: true)) wantLatV = 0;
        double latAcc = v.Siren ? 3.0 : 1.7 + 1.1 * v.Aggression;
        v.LatVel += MathUtil.Clamp(wantLatV - v.LatVel, -latAcc * dt, latAcc * dt);
        v.LatVel = MathUtil.Clamp(v.LatVel, -maxLatV, maxLatV);
        v.Lateral += v.LatVel * move;

        // Nobody holds the exact centre of the lane: a slow drift, wider for a distracted driver,
        // dying away in queues, junctions and manoeuvres.
        bool cruising = v.Bypass == null && !v.Squeezing && Math.Abs(v.LateralTarget) < 0.01 && Math.Abs(v.Lateral) < 0.1
                        && v.Speed > 5 && distBox > 25 && double.IsNaN(v.PulloverS);
        double wAmp = cruising ? 0.1 + ((v.Habits & Habit.Distracted) != 0 ? 0.22 : 0.06 * (v.Id % 3)) : 0;
        v.WanderPhase += dt * (0.18 + 0.05 * (v.Id % 7));
        double wWant = wAmp * (0.7 * Math.Sin(v.WanderPhase) + 0.3 * Math.Sin(v.WanderPhase * 2.3 + v.Id));
        double ew = ErraticWander(v);
        if (!double.IsNaN(ew)) wWant = ew > 0.15 && !KerbClear(v, 10) ? 0.15 : ew;
        v.Wander += (wWant - v.Wander) * Math.Min(1, dt * (double.IsNaN(ew) ? 0.9 : 2.2));

        if (v.S >= v.Path.Length - 12)
        {
            bool far = Vec2.Dist(v.Pos, Player.Pos) > 95;
            if (far && v.S >= v.Path.Length - 0.5) v.Done = true;
            else if (!far) ExtendPath(v);
            if (v.S >= v.Path.Length) v.Done = true;
        }
        if (!v.Done) v.Place(move);
    }

    /// <summary>Curvature of a path around <paramref name="s"/> (1/radius), from the change of heading over 6 m.</summary>
    private static double CurvatureAt(Path p, double s)
    {
        // Worked out once per 3.5 m of path, except at its end, which is still growing.
        int k = (int)Math.Round(s / 3.5);
        s = k * 3.5;
        bool keep = s + 5 < p.Length;
        if (keep)
        {
            while (p.Bends.Count <= k) p.Bends.Add(float.NaN);
            if (!float.IsNaN(p.Bends[k])) return p.Bends[k];
        }
        var a = p.HeadingAt(Math.Max(0, s - 3), 1.5);
        var b = p.HeadingAt(s + 3, 1.5);
        double c = Math.Abs(Math.Atan2(Vec2.Cross(a, b), Vec2.Dot(a, b))) / 6;
        if (keep) p.Bends[k] = (float)c;
        return c;
    }

/// <summary>IDM acceleration towards speed v0 with an obstacle <paramref name="gap"/> metres ahead moving at <paramref name="leadSpeed"/>.</summary>
    private double Idm(Vehicle v, double v0, double gap, double leadSpeed, double s0)
    {
        double a = v.Accel, b = v.Decel, spd = v.Speed;
        double free = v0 < 0.1 ? -b
            : spd <= v0 ? a * (1 - Math.Pow(spd / v0, 4))
            : Math.Max(-b * 1.5, (v0 - spd) * 1.5);
        if (gap >= double.MaxValue / 2) return free;
        double dv = spd - leadSpeed;
        double sStar = s0 + Math.Max(0, spd * v.Headway * HeadwayFactor + spd * dv / (2 * Math.Sqrt(a * b)));
        double ratio = sStar / Math.Max(gap, 0.05);
        return free - a * ratio * ratio;
    }

    /// <summary>
    /// Do not enter a junction unless there is room to leave it: a queue beyond the exit would leave us
    /// stuck in the box, blocking crossing traffic (the classic cause of gridlock).
    /// </summary>
    private static bool ExitClear(Vehicle v, PathStop stop, IRoadUser? lead, double gap)
    {
        if (v.Siren || lead == null || lead is Pedestrian) return true;
        double leadSpeed = lead.Speed * Math.Max(0, Vec2.Dot(lead.Heading, v.Heading));
        if (leadSpeed > 2) return true;
        double toExit = stop.ExitS - (v.S + v.Length / 2);
        return gap - toExit >= v.Length + 1.0;
    }

    /// <summary>
    /// Lateral offset for going round something: the opposite lane on a two-way street; on a one-way street,
    /// as far left as the cars parked along the left kerb allow (0.3 m clearance).
    /// </summary>
    private double BypassLateral(Vehicle v)
    {
        var span = v.Path.SpanAt(v.S) ?? v.Path.SpanAt(v.S + 6);
        var e = span == null ? null : City.Edges[span.Edge];
        if (e is { BusLane: true }) return City.LaneWidth;   // round it by the bus lane: the other way is the central reservation
        if (e != null && (e.Zone == Zone.Motorway || e.Lanes >= 2)) return -City.LaneWidth;
        if (e != null && e.OneWay != 0) return -(e.ParkLat - ParkedCar.Width / 2 - 0.3 - v.Width / 2);
        return e == null ? -3.4 : -2 * e.LaneOff;
    }

    /// <summary>Two-lane road: nobody in the left lane beside or just behind us.</summary>
    /// <param name="pushy">A driver who cuts in only checks right beside them.</param>
    private bool LeftLaneClear(Vehicle v, bool pushy = false)
    {
        var h = v.Heading; var r = h.Right;
        foreach (var u in MovingUsers())
        {
            if (ReferenceEquals(u, v) || Vec2.Dot(u.Heading, h) < 0.5) continue;
            var rel = u.Pos - v.Pos;
            double f = Vec2.Dot(rel, h), l = Vec2.Dot(rel, r);
            double back = pushy ? 6 : 25 + Math.Max(0, u.Speed - v.Speed) * 2;
            if (l < -1.6 && l > -5.5 && f > -back && f < 30) return false;
        }
        return true;
    }

    /// <summary>There is a gap to pull back into beyond the obstacle (no queue right after it).</summary>
    private bool RoomBeyond(Vehicle v, IRoadUser obstacle)
    {
        var h = v.Heading; var r = h.Right;
        foreach (var u in MovingUsers())
        {
            if (ReferenceEquals(u, v) || ReferenceEquals(u, obstacle) || Vec2.Dot(u.Heading, h) < 0.5) continue;
            var rel = u.Pos - obstacle.Pos;
            double f = Vec2.Dot(rel, h), l = Vec2.Dot(rel, r);
            if (f > 0 && f < obstacle.Length / 2 + v.Length + 9 && Math.Abs(l) < 2.2 && u.Speed < 3) return false;
        }
        return true;
    }

    /// <summary>No parked car along our right-hand kerb for the next <paramref name="range"/> metres.</summary>
    private bool KerbClear(Vehicle v, double range)
    {
        var h = v.Heading; var r = h.Right;
        foreach (var pc in City.ParkedNear(v.Pos, range + 6))
        {
            var rel = pc.Pos - v.Pos;
            double f = Vec2.Dot(rel, h), l = Vec2.Dot(rel, r);
            if (f > -5 && f < range && l > 0 && l < 4.5) return false;
        }
        return true;
    }

    /// <summary>Nobody is alongside in the lane we would move back into after going round something.</summary>
    /// <param name="tight">Cutting in: only a bumper-to-bumper overlap stops them.</param>
    private bool LaneClearToReturn(Vehicle v, bool tight = false)
    {
        var h = v.Heading; var r = h.Right;
        foreach (var u in MovingUsers())
        {
            if (ReferenceEquals(u, v)) continue;
            var rel = u.Pos - v.Pos;
            double f = Vec2.Dot(rel, h), l = Vec2.Dot(rel, r);
            double reach = (v.Length + u.Length) / 2 + (tight ? 0.3 : 1.5);
            if (l <= 0.6 || l >= -v.Lateral + 1.6) continue;
            if (Math.Abs(f) < reach) return false;
            // Someone faster coming up in that lane: wait until they have gone by (moving over takes ~2 s).
            double closing = u.Speed - v.Speed;
            if (!tight && f < 0 && closing > 0 && -f - reach < closing * 2.5) return false;
        }
        return true;
    }

    /// <summary>A vehicle that is not going anywhere soon: a broken-down truck, or a taxi stopped with its hazards on.</summary>
    private static bool IsObstacle(Vehicle v) => v.Kind == VehicleKind.Parked || (v.Hazard && v.Speed < 0.3);

    /// <summary>Taxi pick-up: pick a kerb spot ahead, stop there with hazards for a few seconds, then rejoin. Returns the stop gap.</summary>
    private double UpdatePullover(Vehicle v, double dt, double distBox)
    {
        bool doublePark = v.Kind != VehicleKind.Taxi;
        if (double.IsNaN(v.PulloverS))
        {
            if (v.IsScenario || Time < v.NextPulloverAt || distBox < 45 || v.Bypass != null) return double.MaxValue;
            // Taxis: ~4% chance per second. Double-parkers: now and then, on town streets only.
            if (_rng.NextDouble() > (doublePark ? 0.012 : 0.04) * dt) return double.MaxValue;
            var span = v.Path.SpanAt(v.S + 22);
            if (span == null || span != v.Path.SpanAt(v.S)) return double.MaxValue;
            var e = City.Edges[span.Edge];
            if (e.Structure != Structure.None || e.BusLane || doublePark && (e.Zone != Zone.City || e.HasNarrow)) return double.MaxValue;
            var (spot, dir) = v.Path.Sample(v.S + 22);
            var kerb = spot + dir.Right * 1.0;
            // A taxi needs the whole run-in to the kerb free of parked cars, not just the spot itself.
            if (!doublePark)
                for (double a = 4; a <= 26; a += 2)
                {
                    var (q, qd) = v.Path.Sample(v.S + a);
                    var kq = q + qd.Right * (e.ParkLat - e.DriveOff);
                    if (City.ParkedNear(kq, 4).Any(pc => Vec2.Dist(pc.Pos, kq) < 3.6)) return double.MaxValue;
                }
            if (e.HasCrosswalk && Vec2.Dist(City.Nodes[e.A].Pos + e.Dir * e.CrosswalkS, kerb) < 10) return double.MaxValue;
            v.PulloverS = v.S + 22;
            v.PulloverTimer = 0;
            return double.MaxValue;
        }

        double toSpot = v.PulloverS - v.S;
        // The stop-gap model halts 0.4 m short of the spot: count anything within a metre, once stopped, as arrived.
        bool arrived = toSpot <= 0.3 || (toSpot < 1.0 && v.Speed < 0.5);
        if (!arrived && v.PulloverTimer == 0)
        {
            // A double-parker only edges over a little: the parked cars are at the kerb.
            if (toSpot < 14) { v.LateralTarget = doublePark ? 0.3 : 0.85; v.Signal = 1; }
            return toSpot;
        }
        // Stopped (at the kerb, or in the lane).
        v.PulloverTimer += dt;
        v.Hazard = true;
        if (v.PulloverTimer < (doublePark ? 15 + (v.Id % 25) : 5 + (v.Id % 5))) return 0;
        // Rejoin the lane once nothing is passing on our left.
        bool passing = MovingUsers().Any(u => !ReferenceEquals(u, v) && Vec2.Dist(u.Pos, v.Pos) < 12
            && Vec2.Dot(u.Pos - v.Pos, v.Heading) < 4 && Vec2.Dot(u.Pos - v.Pos, v.Heading.Right) < 0);
        if (passing) return 0;
        v.Signal = -1;
        v.Hazard = false;
        v.LateralTarget = 0;
        v.PulloverS = double.NaN;
        v.PulloverTimer = 0;
        v.NextPulloverAt = Time + 40 + _rng.NextDouble() * 40;
        return double.MaxValue;
    }

    private void ExtendPath(Vehicle v)
    {
        if (ExtendGrandPath(v)) return;
        var seq = v.Path.NodeSeq;
        if (seq.Count < 2 || v.Path.Spans.Count == 0) return;
        var lastSpan = v.Path.Spans[^1];
        if (v.S < lastSpan.S0) return;
        int a = seq[^2], b = seq[^1];
        var walk = City.RandomWalk(_rng, b, a, 8, AllowedFor(v.Kind));
        if (walk.Count < 2) return;
        var nodes = new List<int> { a };
        nodes.AddRange(walk);
        v.S = v.S - lastSpan.S0 + lastSpan.StartOffset;
        v.Path = Path.Build(City, nodes);
    }

    // ------------------------------------------------------------------ spawning

    /// <summary>Share of drivers with bad habits, and of pedestrians who cross anywhere.</summary>
    private double HabitShare => new[] { 0.0, 0.18, 0.4 }[Config.Behaviour] * (Rush ? 1.25 : Sunday ? 0.7 : 1.0);
    private double RecklessShare => new[] { 0.03, 0.12, 0.28 }[Config.Behaviour] * (Rush ? 1.3 : 1.0);

    private readonly List<Edge> _nearEdges = new();
    private Vec2 _nearAt = new(double.NaN, 0);

    /// <summary>Loaded edges within ~300 m of the player (refreshed as the player moves).</summary>
    private List<Edge> NearEdges()
    {
        if (double.IsNaN(_nearAt.X) || Vec2.Dist(_nearAt, Player.Pos) > 30)
        {
            _nearAt = Player.Pos;
            _nearEdges.Clear();
            foreach (var e in City.LoadedEdges)
            {
                var mid = (City.Nodes[e.A].Pos + City.Nodes[e.B].Pos) * 0.5;
                if (Vec2.Dist(mid, Player.Pos) < 300 + e.Length / 2) _nearEdges.Add(e);
            }
        }
        return _nearEdges;
    }

    private void SpawnInitialTraffic()
    {
        int n = VehicleTarget;
        for (int k = 0; k < n; k++) SpawnAmbient(initial: true);
        if (Situation == null) for (int k = 0; k < 2; k++) SpawnAmbientPedestrian();
        int w = WalkerTargetNow;
        for (int k = 0; k < w; k++) SpawnWalker(initial: true);
    }

    private double _thinAt;

    /// <summary>The streets are emptying: one car after another goes home, always one the learner cannot see well.</summary>
    private void ThinTraffic()
    {
        if (Time < _thinAt) return;
        _thinAt = Time + 0.8;
        Vehicle? far = null; double fd = 130;
        foreach (var v in Vehicles)
        {
            if (v.IsScenario || v.Stationed || v.Kind == VehicleKind.Police) continue;
            var rel = v.Pos - Player.Pos;
            double d = rel.Length * (Vec2.Dot(rel, Player.Heading) < 0 ? 1.5 : 1);   // behind us first
            if (d > fd) { fd = d; far = v; }
        }
        if (far != null) far.Done = true;
    }

    private void MaintainTraffic()
    {
        int ambient = 0;
        foreach (var v in Vehicles) if (!v.IsScenario) ambient++;
        int target = VehicleTarget;
        if (ambient > target + 3 && Drill == null && Situation == null) ThinTraffic();
        // Up to two a tick, so traffic builds up quickly on entering a busy city.
        if (ambient < target) SpawnAmbient(initial: false);
        if (ambient + 1 < target) SpawnAmbient(initial: false);
        int crossers = 0, walkers = 0;
        foreach (var p in Pedestrians)
        {
            if (p.State == PedState.Done) continue;
            if (p.Ambient) walkers++;
            else if (!p.Scenario) crossers++;
        }
        if (Situation == null && crossers < 1 && _rng.NextDouble() < 0.01) SpawnAmbientPedestrian();
        if (walkers < WalkerTargetNow) SpawnWalker(initial: false);
        CheckMistakeWatch();
    }

    // ------------------------------------------------------------------ other road users' mistakes

    private readonly Dictionary<MistakeKind, double> _lastMistakeNote = new();
    private readonly List<(double t, MistakeKind kind)> _mistakeWatch = new();
    private double _lastAnyMistakeNote = -99;

    /// <summary>
    /// Another road user broke the rules close to the player: a remark from the examiner, then a pass
    /// a few seconds later if the player anticipated it (no collision).
    /// </summary>
    private void NoteMistake(IRoadUser who, MistakeKind kind, int node)
    {
        if (who is Vehicle { IsScenario: true } || who is Pedestrian { Scenario: true }) return;
        // Only what concerns the player: close by, and ahead of or beside the car rather than behind it.
        var rel = who.Pos - Player.Pos;
        if (rel.Length > 45 || (kind != MistakeKind.Crash && Vec2.Dot(rel, Player.Heading) < -6)) return;
        if (_lastMistakeNote.TryGetValue(kind, out var t) && Time - t < 75) return;
        if (Time - _lastAnyMistakeNote < 20) return;
        _lastMistakeNote[kind] = Time;
        _lastAnyMistakeNote = Time;
        var (title, detail, lesson) = kind switch
        {
            MistakeKind.RedLight => ("Another driver ran a red light",
                "Even on green, look left and right before crossing a junction: someone may still come through on red.", "priorities"),
            MistakeKind.RollingStop => ("Another driver rolled through a STOP",
                "Not everyone respects the STOP. With priority, keep a foot over the brake when a car arrives fast from a side road.", "priorities"),
            MistakeKind.ForcedWay => ("Another driver forced their way",
                "Having priority does not mean you may hit someone who takes it: slow down and let them pass.", "priorities"),
            MistakeKind.CutIn => ("A driver cut in front of you",
                "Lift off and leave space again. Never brake-check or chase someone who cut in.", "sharing"),
            MistakeKind.IllegalOvertake => ("A driver overtook across the continuous line",
                "Be ready to slow down and let a dangerous overtaker back in: avoiding the collision comes first.", "sharing"),
            MistakeKind.Erratic => ("A driver ahead is driving erratically",
                "Weaving, braking for nothing, surging: keep well back, do not overtake in a hurry, and be ready to stop. Report them if you can do so safely.", "sharing"),
            MistakeKind.Crash => ("Accident: another driver crashed",
                "Slow right down, pass the wreck carefully and only when the way is clear. Never stop to watch: you could cause a second accident.", "emergency"),
            _ => ("A pedestrian crossed away from the crossing",
                "In town people step out anywhere, especially near shops, bus stops and parked cars. Keep a speed at which you can stop.", "vulnerable")
        };
        AddEvent(new DriveEvent(Time, Severity.Info, "other-" + kind.ToString().ToLowerInvariant(), title, detail, lesson));
        _mistakeWatch.Add((Time, kind));
    }

    private void CheckMistakeWatch()
    {
        for (int k = _mistakeWatch.Count - 1; k >= 0; k--)
        {
            var (t, kind) = _mistakeWatch[k];
            if (Time - t < 6) continue;
            _mistakeWatch.RemoveAt(k);
            bool bad = false;
            for (int i = Events.Count - 1; i >= 0 && Events[i].Time >= t; i--)
                if (Events[i].Code.StartsWith("collision") || Events[i].Code.StartsWith("hit-ped") || Events[i].Code == "pedestrian-near")
                { bad = true; break; }
            if (bad) continue;
            Pass("anticipated-" + kind.ToString().ToLowerInvariant(), "Anticipated another road user's mistake",
                kind == MistakeKind.Jaywalk
                    ? "Someone stepped out where you could not expect it, and you kept control and gave them room."
                    : "Another road user broke the rules near you and you avoided any conflict. That is defensive driving.",
                kind == MistakeKind.Jaywalk ? "vulnerable" : "priorities");
        }
    }

    // ------------------------------------------------------------------ pavement walkers

    /// <summary>Distance of walkers from the road centreline: the inner half of the pavement, clear of parked cars.</summary>
    private static double WalkLateral(Edge e) => e.Half + Math.Min(2.1, e.Shoulder * 0.7);

    private double WalkLo(Edge e) => City.Nodes[e.A].Box + 1;
    private double WalkHi(Edge e) => e.Length - City.Nodes[e.B].Box - 1;

    private void SpawnWalker(bool initial)
    {
        var near = NearEdges();
        if (near.Count == 0) return;
        for (int attempt = 0; attempt < 8; attempt++)
        {
            var e = near[_rng.Next(near.Count)];
            if (!e.Street) continue;
            if (attempt < 6 && !AcceptSpawnOn(e, true)) continue;
            double lo = WalkLo(e), hi = WalkHi(e);
            if (hi - lo < 4) continue;
            double s = lo + _rng.NextDouble() * (hi - lo);
            int side = _rng.Next(2) == 0 ? 1 : -1;
            var pos = WalkerPos(e, side, s, 0);
            double d = Vec2.Dist(pos, Player.Pos);
            if (d > 140 || d < (initial ? 12 : 45)) continue;
            var p = new Pedestrian
            {
                Id = NewId(), Ambient = true, State = PedState.Walking, Color = _rng.Next(6), Outfit = _rng.Next(6),
                Child = (e.School && !Weekend && _rng.NextDouble() < 0.5) || _rng.NextDouble() < (Hour > 7 && Hour < 9 && !Weekend ? 0.12 : Darkness > 0.6 ? 0.01 : Weekend && Hour > 10 && Hour < 20 ? 0.12 : 0.07),
                WalkEdge = e.Id, WalkSide = side, WalkDir = _rng.Next(2) == 0 ? 1 : -1, WalkS = s,
                Pace = 1.1 + _rng.NextDouble() * 0.45, Edge = e.Id, Reckless = _rng.NextDouble() < RecklessShare
            };
            if (p.Child) p.Pace *= 0.85;
            if (Rush) p.Pace *= 1.08;   // people in a hurry
            p.BasePace = p.Pace;
            p.Pos = WalkerGoal(p);
            p.Heading = e.Dir * p.WalkDir;
            p.Gait = p.Pace;
            Pedestrians.Add(p);
            return;
        }
    }

    private Vec2 WalkerPos(Edge e, int side, double s, double jitter)
        => City.Nodes[e.A].Pos + e.Dir * s + e.Dir.Right * (side * (WalkLateral(e) + jitter));

    /// <summary>The point on the pavement a walker is heading for. People keep to the right, each a little differently.</summary>
    private Vec2 WalkerGoal(Pedestrian p)
        => WalkerPos(City.Edges[p.WalkEdge], p.WalkSide, p.WalkS, p.WalkDir * p.WalkSide * 0.3 + (p.Id % 5) * 0.06 - 0.04 + p.Aside);

    /// <summary>Walks towards a point: turning as people turn, getting under way and slowing down. True once there.</summary>
    private static bool StepTowards(Pedestrian p, Vec2 goal, double pace, double dt, bool stop)
    {
        var rel = goal - p.Pos;
        double d = rel.Length;
        if (d < 0.05) { p.Gait = 0; return true; }
        var dir = rel.Normalized;
        double off = TurnTo(p, dir, dt);
        // Nobody walks sideways: turn first, then go; and come to rest at the goal rather than run into it.
        double want = pace * Math.Max(0.12, Math.Cos(Math.Min(Math.Abs(off), 1.5)));
        if (stop) want = Math.Min(want, Math.Sqrt(2 * 1.6 * d) + 0.08);
        p.Gait += MathUtil.Clamp(want - p.Gait, -3.5 * dt, 2.4 * dt);
        double step = p.Gait * dt;
        if (step >= d) { p.Pos = goal; return true; }
        p.Pos += (d < 0.6 || p.State == PedState.Crossing ? dir : p.Heading) * step;
        return false;
    }

    /// <summary>Turns a pedestrian towards a direction; returns the angle still to go.</summary>
    private static double TurnTo(Pedestrian p, Vec2 dir, double dt)
    {
        double off = MathUtil.WrapAngle(dir.Angle - p.Heading.Angle), turn = MathUtil.Clamp(off, -3.6 * dt, 3.6 * dt);
        if (Math.Abs(off) > 1e-3) p.Heading = Vec2.FromAngle(p.Heading.Angle + turn);
        return off - turn;
    }

    /// <summary>Somebody right ahead on the pavement: go round them.</summary>
    private void LookWhereYouGo(Pedestrian p, double dt)
    {
        if (Time > p.NextLookAt)
        {
            p.NextLookAt = Time + 0.25;
            p.AsideTo = 0;
            var away = City.Edges[p.WalkEdge].Dir.Right * p.WalkSide;   // away from the road
            foreach (var o in Pedestrians)
            {
                if (ReferenceEquals(o, p)) continue;
                var rel = o.Pos - p.Pos;
                if (Math.Abs(rel.X) > 2.6 || Math.Abs(rel.Y) > 2.6) continue;
                double ahead = Vec2.Dot(rel, p.Heading);
                if (ahead < 0.1 || ahead > 2.6 || Math.Abs(Vec2.Dot(rel, p.Heading.Right)) > 0.55) continue;
                if (o.Gait > p.Gait + 0.1 && Vec2.Dot(o.Heading, p.Heading) > 0.5) continue;      // faster than us
                p.AsideTo = Vec2.Dot(rel, away) > 0.15 ? -0.15 : 0.5;   // rather away from the road
                break;
            }
        }
        p.Aside += MathUtil.Clamp(p.AsideTo - p.Aside, -0.8 * dt, 0.8 * dt);
    }

    private const double LeadLength = 1.3;   // a walker follows a point this far ahead, which rounds the corners off

    /// <summary>Moves the point a walker follows along the pavement, as far as they have kept up with it.</summary>
    private void LeadOn(Pedestrian p, double dt)
    {
        if (Vec2.Dist(p.Pos, WalkerGoal(p)) < LeadLength) p.WalkS += p.WalkDir * p.Pace * 1.8 * dt;
    }

    /// <summary>Across the road: they walk on along the pavement on that side, out of the story.</summary>
    private void WalkAway(Pedestrian p, double dt)
    {
        if (!p.Leaving)
        {
            if (p.Animal || p.Edge < 0 || City.Edges[p.Edge] is not { Zone: Zone.City } e0) { p.Gait = 0; return; }
            var rel = p.Pos - City.Nodes[e0.A].Pos;
            p.Leaving = true;
            p.WalkEdge = p.Edge;
            p.WalkSide = Vec2.Dot(rel, e0.Dir.Right) >= 0 ? 1 : -1;
            p.WalkS = Vec2.Dot(rel, e0.Dir);
            p.WalkDir = p.Id % 2 == 0 ? 1 : -1;
        }
        var e = City.Edges[p.WalkEdge];
        LookWhereYouGo(p, dt);
        if (p.WalkS > WalkLo(e) && p.WalkS < WalkHi(e)) LeadOn(p, dt);
        StepTowards(p, WalkerGoal(p), p.BasePace, dt, stop: p.WalkS <= WalkLo(e) || p.WalkS >= WalkHi(e));
    }

    private void UpdateWalker(Pedestrian p, double dt)
    {
        var e = City.Edges[p.WalkEdge];
        double before = p.WalkS;
        LookWhereYouGo(p, dt);
        LeadOn(p, dt);
        double lo = WalkLo(e), hi = WalkHi(e);

        // Passing a zebra crossing: sometimes cross the road here.
        if (Situation != null) { }   // in a guided drive only the people in the script cross
        else if (e.HasCrosswalk && p.LastCrossedEdge != e.Id
            && (before - e.CrosswalkS) * (p.WalkS - e.CrosswalkS) <= 0)
        {
            p.LastCrossedEdge = e.Id;
            if (_rng.NextDouble() < 0.45)
            {
                BeginCrossing(p, e, e.CrosswalkS, p.WalkSide, zebra: true, jay: false, e.Id, -p.WalkSide, p.WalkDir, e.CrosswalkS + p.WalkDir * 0.5);
                return;
            }
        }
        // Crossing mid-block, away from any crossing: the reckless often, others now and then
        // (boulevards only by the reckless, who climb over the central reservation).
        else if (p.WalkS > lo + 8 && p.WalkS < hi - 8 && !e.HasNarrow && (e.Lanes < 2 || p.Reckless)
                 && !(e.HasCrosswalk && Math.Abs(p.WalkS - e.CrosswalkS) < 25)
                 && _rng.NextDouble() < (p.Reckless ? 0.05 : 0.003 * new[] { 0.3, 1.0, 1.5 }[Config.Behaviour]) * dt * (Rush ? 1.4 : 1.0))
        {
            BeginCrossing(p, e, p.WalkS, p.WalkSide, zebra: false, jay: true, e.Id, -p.WalkSide, p.WalkDir, p.WalkS);
            return;
        }

        if (p.WalkS < lo || p.WalkS > hi)
        {
            if (Vec2.Dist(p.Pos, Player.Pos) > 95) { p.State = PedState.Done; return; }
            TurnCorner(p, e, p.WalkS > hi ? e.B : e.A);
            if (p.State != PedState.Walking) return;
        }
        StepTowards(p, WalkerGoal(p), p.Pace, dt, stop: false);
    }

    /// <summary>
    /// Set a pedestrian up to cross <paramref name="cross"/> at distance <paramref name="s"/> from its A end,
    /// starting from side <paramref name="fromSide"/>, then to walk on along the resume edge.
    /// </summary>
    private void BeginCrossing(Pedestrian p, Edge cross, double s, int fromSide, bool zebra, bool jay,
                               int resumeEdge, int resumeSide, int resumeDir, double resumeS)
    {
        var cw = City.Nodes[cross.A].Pos + cross.Dir * s;
        var r = cross.Dir.Right * fromSide;
        double half = cross.HalfAt(s) + 1.0;
        p.From = cw + r * half;
        p.To = cw - r * half;
        p.Edge = cross.Id;
        p.OnCrosswalk = zebra;
        p.Jaywalk = jay;
        p.ResumeEdge = resumeEdge; p.ResumeSide = resumeSide; p.ResumeDir = resumeDir; p.ResumeS = resumeS;
        p.Timer = zebra ? -0.5 - _rng.NextDouble() * 2 : -0.3 - _rng.NextDouble() * (p.Reckless ? 0.5 : 1.5);
        p.State = PedState.Waiting;
    }

    /// <summary>
    /// At the end of a block: follow the pavement round the corner, or carry straight on across the side street
    /// (at the lights, on the pedestrians' phase; elsewhere when there is a gap; the reckless whenever), or turn back.
    /// </summary>
    private void TurnCorner(Pedestrian p, Edge e, int node)
    {
        var n = City.Nodes[node];
        var back = node == e.B ? -e.Dir : e.Dir;             // from the node back along e
        var outward = e.Dir.Right * p.WalkSide;                // from the road towards this pavement
        Edge? side = null, ahead = null;
        if (!n.Roundabout && !n.Crossing)
            foreach (var id in n.Edges)
            {
                if (id == e.Id) continue;
                var e2 = City.Edges[id];
                if (!e2.Street) continue;
                var leave = e2.A == node ? e2.Dir : -e2.Dir;
                if (Vec2.Dot(leave, outward) > 0.9) side = e2;
                else if (Vec2.Dot(leave, back) < -0.9) ahead = e2;
            }

        bool lights = n.Control == NodeControl.Light && n.Degree >= 3;
        if (Situation == null && side != null && ahead != null && (side.Lanes < 2 || lights || p.Reckless) && _rng.NextDouble() < 0.4)
        {
            var e2 = side;
            // Just outside the box: clear of the first car waiting at the stop line (1 m before the box).
            double s2 = e2.A == node ? n.Box + 0.5 : e2.Length - n.Box - 0.5;
            int fromSide = Vec2.Dot(back, e2.Dir.Right) > 0 ? 1 : -1;
            int dir3 = ahead.A == node ? 1 : -1;
            int side3 = Vec2.Dot(outward, ahead.Dir.Right) > 0 ? 1 : -1;
            double s3 = ahead.A == node ? WalkLo(ahead) : WalkHi(ahead);
            bool againstLight = lights && p.Reckless;
            BeginCrossing(p, e2, s2, fromSide, zebra: false, jay: againstLight, ahead.Id, side3, dir3, s3);
            if (lights && !p.Reckless)
            {
                p.WaitLightNode = node;
                p.WaitLightDir = e2.A == node ? -e2.Dir : e2.Dir;   // the traffic on the side street, heading into the junction
            }
            return;
        }
        if (side != null)
        {
            p.WalkEdge = side.Id;
            p.WalkDir = side.A == node ? 1 : -1;
            p.WalkSide = Vec2.Dot(back, side.Dir.Right) > 0 ? 1 : -1;
            p.WalkS = side.A == node ? WalkLo(side) : WalkHi(side);
            p.Edge = side.Id;
            return;
        }
        p.WalkDir = -p.WalkDir;
        p.WalkS = Math.Clamp(p.WalkS, WalkLo(e), Math.Max(WalkLo(e), WalkHi(e)));
    }

    /// <summary>
    /// Pedestrians wait for a gap: nobody steps out in front of a vehicle that could not stop comfortably.
    /// The reckless only check that a car could still stop with firm braking.
    /// </summary>
    private bool SafeToCross(Pedestrian p)
    {
        var cw = (p.From + p.To) * 0.5;
        double decel = p.Reckless ? 5.5 : 1.5, react = p.Reckless ? 0.8 : 1.5, min = p.Reckless ? 4 : 16;
        if (p.Jaywalk && !p.Reckless) { decel = 1.3; min = 20; }   // no priority here: civil people wait for a real gap
        double reach = Math.Max(6, (p.From - p.To).Length / 2 + 1);
        // A driver who has been waiting at the crossing gets a turn: nobody steps out right in front of their bumper.
        foreach (var v in Vehicles)
        {
            if (v.Speed > 0.5 || v.StoppedTime < (p.OnCrosswalk ? 10 : 4) || v.Kind == VehicleKind.Parked || v.Hazard) continue;
            var relV = cw - v.Pos;
            double front = Vec2.Dot(relV, v.Heading) - v.Length / 2;
            if (front > -1 && front < 5 && Math.Abs(Vec2.Dot(relV, v.Heading.Right)) < reach) return false;
        }
        foreach (var u in MovingUsers())
        {
            if (u.Speed < 0.5) continue;
            var rel = cw - u.Pos;
            double along = Vec2.Dot(rel, u.Heading);
            if (along < -2 || Math.Abs(Vec2.Dot(rel, u.Heading.Right)) > reach) continue;
            if (along < Math.Max(min, u.Speed * u.Speed / (2 * decel) + u.Speed * react)) return false;
        }
        return true;
    }

    /// <summary>A waiting pedestrian may step off the kerb now.</summary>
    private bool MayCross(Pedestrian p)
    {
        if (p.WaitLightNode >= 0)
        {
            var n = City.Nodes[p.WaitLightNode];
            // Cross while the side-street traffic is held at red, with time to reach the far side.
            double red = City.RedFor(n, p.WaitLightDir, Time);
            double crossT = (p.From - p.To).Length / Math.Max(p.Pace, 0.8);
            // A wide boulevard takes longer than the red phase: start early in it, and drivers wait for the stragglers.
            if (red < 1.0 || red > Math.Max(3.5, 14 - crossT)) return false;
        }
        return SafeToCross(p);
    }

    private Vehicle? SpawnAmbient(bool initial)
    {
        var near = NearEdges();
        if (near.Count == 0) return null;
        bool patrol = PatrolDue();
        for (int attempt = 0; attempt < 12; attempt++)
        {
            var e = near[_rng.Next(near.Count)];
            var mid = (City.Nodes[e.A].Pos + City.Nodes[e.B].Pos) * 0.5;
            double dm = Vec2.Dist(mid, Player.Pos);
            if (dm > 270 + e.Length / 2) continue;
            if (attempt < 9 && !AcceptSpawnOn(e, false)) continue;
            var kind = patrol ? VehicleKind.Police : RandomKind(e.Zone);
            var allowed = AllowedFor(kind);
            if (!allowed(e)) continue;
            // On the motorway course a tractor, cart or scooter would come to a dead end at the slip road, and block it.
            if (City.Course is { Kind: CourseKind.Motorway } && kind is (VehicleKind.Tractor or VehicleKind.Cart or VehicleKind.Scooter)) continue;
            int from = e.OneWay switch { 1 => e.A, -1 => e.B, _ => _rng.Next(2) == 0 ? e.A : e.B };
            int to = e.Other(from);
            var walk = City.RandomWalk(_rng, to, from, 10, allowed);
            if (walk.Count < 2) continue;
            var nodes = new List<int> { from };
            nodes.AddRange(walk);
            var path = Path.Build(City, nodes);
            double s = _rng.NextDouble() * Math.Max(1, e.Length - City.Nodes[e.A].Box - City.Nodes[e.B].Box - 4);
            var (pos, sdir) = path.Sample(s);
            double d = Vec2.Dist(pos, Player.Pos);
            if (d < (initial ? 30 : 80) || d > 280) continue;
            bool clash = false;
            foreach (var o in Vehicles)
            {
                if (Vec2.Dist(o.Pos, pos) < 12) { clash = true; break; }
                // Not just in front of someone travelling fast in the same direction: they could not stop in time.
                if (Vec2.Dot(o.Heading, sdir) < 0.7) continue;
                var rel = pos - o.Pos;
                double ahead = Vec2.Dot(rel, o.Heading);
                if (ahead > 0 && ahead < o.Speed * o.Speed / 5 + 15 && Math.Abs(Vec2.Dot(rel, o.Heading.Right)) < 2.5) { clash = true; break; }
            }
            if (clash) continue;
            if (path.Narrows.Any(nw => s > nw.EnterS - 10 && s < nw.ExitS + 2)) continue;
            var v = AddVehicle(path, s, kind, kind == VehicleKind.Taxi ? TaxiColor : _rng.Next(8), kind == VehicleKind.Tractor ? 7 : kind == VehicleKind.Cart ? 3.6 : 99);
            v.Speed = Math.Min(v.Cruise, Math.Min(MathUtil.Ms(e.SpeedLimit) * 0.85, ZoneCruise(e.Zone)));
            if (patrol) _nextPatrolAt = Time + 60 + _rng.NextDouble() * 60;
            // Arrive at a speed that can still stop behind whatever is ahead.
            var (lead, gap) = FindLead(v, 90);
            if (lead != null) v.Speed = Math.Min(v.Speed, Math.Sqrt(2 * 3.0 * Math.Max(0, gap - 6)));
            return v;
        }
        return null;
    }

    private VehicleKind RandomKind(Zone zone)
    {
        double r = _rng.NextDouble();
        // Rush hour: more buses and scooters in town; at midday more vans making deliveries.
        double bus = Rush ? 0.12 : 0.09, van = Hour > 10.5 && Hour < 16 ? 0.19 : 0.15;
        // Fewer riders set out in the rain, the fog or a sand wind.
        double moto = (zone == Zone.Motorway ? 0.07 : 0.12) * (Precip > 0.1 || Dust > 0.3 || FogLevel > 0.4 ? 0.4 : 1);
        return zone switch
        {
            Zone.Motorway => r < 0.16 ? VehicleKind.Truck : r < 0.24 ? VehicleKind.Bus : r < 0.34 ? VehicleKind.Van : r < 0.34 + moto ? VehicleKind.Motorcycle : VehicleKind.Car,
            Zone.Rural => r < 0.16 ? VehicleKind.Truck : r < 0.22 ? VehicleKind.Bus : r < 0.32 ? VehicleKind.Van : r < 0.42 ? VehicleKind.Tractor
                        : r < 0.48 ? VehicleKind.Cart : r < 0.54 ? VehicleKind.Scooter : r < 0.54 + moto ? VehicleKind.Motorcycle : VehicleKind.Car,
            Zone.Mountain => r < 0.3 ? VehicleKind.Truck : r < 0.36 ? VehicleKind.Bus : r < 0.48 ? VehicleKind.Van : r < 0.54 ? VehicleKind.Cart : r < 0.54 + moto ? VehicleKind.Motorcycle : VehicleKind.Car,
            _ => r < 0.05 ? VehicleKind.Truck : r < bus ? VehicleKind.Bus : r < van ? VehicleKind.Van : r < van + (Rush ? 0.14 : 0.11) ? VehicleKind.Scooter
               : r < van + 0.27 ? VehicleKind.Taxi : r < van + 0.27 + moto ? VehicleKind.Motorcycle : VehicleKind.Car
        };
    }

    /// <summary>Petit taxis share one colour per city (red, blue, beige or green, as in Casablanca, Rabat, Marrakech, Tangier).</summary>
    private int TaxiColor => City.Seed % 4;

    private Vehicle AddVehicle(Path path, double s, VehicleKind kind, int color, double cruise, bool scenario = false, Random? random = null)
    {
        var rng = random ?? _rng;   // cyclists draw from their own, so they leave the rest of the drive as it was
        var model = kind is VehicleKind.Car or VehicleKind.Taxi
            ? kind == VehicleKind.Taxi ? CarModel.Sedan : (CarModel)rng.Next(4)
            : kind == VehicleKind.Motorcycle ? CarModels.Motorcycles[rng.Next(CarModels.Motorcycles.Length)] : CarModel.Sedan;
        var v = new Vehicle
        {
            Id = NewId(), Kind = kind, Model = model, Color = color, Path = path, S = s, Cruise = cruise, IsScenario = scenario,
            Speed = s > 0 ? Math.Min(cruise, 8) : 4, CruiseFactor = scenario ? 1 : 0.85 + rng.NextDouble() * 0.3
        };
        // Personality: calm drivers keep longer gaps and react later; assertive ones accelerate harder and
        // drive a little over the limit. Scenario cars stay predictable so their timing works.
        double agg = scenario ? 0.5 : rng.NextDouble();
        v.Aggression = agg;
        v.Accel = 1.6 + agg * 1.2;
        v.Decel = 2.6 + agg * 1.0;
        v.Headway = 1.75 - agg * 0.75;
        v.MinGap = 2.6 - agg * 0.9;
        v.Reaction = scenario ? 0.4 : 0.35 + (1 - agg) * 0.8 + rng.NextDouble() * 0.3;
        v.SpeedFactor = scenario ? 0.95 : 0.86 + agg * 0.22;
        v.NextPulloverAt = 8 + rng.NextDouble() * 30;
        if (!scenario && kind is not (VehicleKind.Ambulance or VehicleKind.Parked or VehicleKind.Police or VehicleKind.Bicycle)) AssignHabits(v);
        switch (kind)
        {
            case VehicleKind.Car:
            case VehicleKind.Taxi:
            case VehicleKind.Police:
                var profile = CarModels.Get(model);
                v.Length = profile.Length;
                v.Width = profile.Width;
                v.Accel *= profile.PowerFactor;
                break;
            case VehicleKind.Truck: v.Length = 7.5; v.Width = 2.4; v.Cruise = Math.Min(cruise, 24); v.SpeedFactor = Math.Min(v.SpeedFactor, 0.8); v.Accel = 1.0; v.Headway = Math.Max(v.Headway, 1.4); break;
            case VehicleKind.Bus: v.Length = 10; v.Width = 2.5; v.Cruise = Math.Min(cruise, 25); v.SpeedFactor = Math.Min(v.SpeedFactor, 0.85); v.Accel = 1.0; v.Headway = Math.Max(v.Headway, 1.4); break;
            case VehicleKind.Tractor: v.Length = 4.6; v.Width = 2.1; v.Cruise = Math.Min(cruise, 7); v.Accel = 0.9; v.Headway = 1.6; break;
            case VehicleKind.Cart:
                v.Length = 3.8; v.Width = 1.5; v.Cruise = Math.Min(cruise, 3.6); v.Accel = 0.7; v.Headway = 1.4; v.MinGap = 1.8;
                // One cart in three is drawn by a horse: longer, and a trot faster (decided by the id, so no draw changes the rest of the drive).
                if (v.Id % 3 == 0) { v.Color = 8 + v.Color % 2; v.Length = 4.6; v.Width = 1.6; if (cruise >= 3.6) v.Cruise = 4.4; }
                break;
            case VehicleKind.Van: v.Length = 5.2; v.Width = 2.0; v.Accel = Math.Min(v.Accel, 1.8); break;
            case VehicleKind.Bicycle: v.Length = 1.75; v.Width = 0.6; v.Cruise = Math.Min(cruise, 4.5 + rng.NextDouble() * 1.5); v.Accel = 0.9; v.Decel = 2.2; v.MinGap = 1.4; v.Headway = 1.0; v.Reaction = 0.5; break;
            case VehicleKind.Scooter: v.Length = 1.9; v.Width = 0.8; v.Accel = 2.8; v.MinGap = 1.6; v.Headway = 0.9; v.Reaction = 0.3; break;
            case VehicleKind.Motorcycle: v.Length = CarModels.Get(model).Length; v.Width = CarModels.Get(model).Width; v.Accel = 3.2; v.MinGap = 1.8; v.Headway = Math.Min(v.Headway, 1.2); v.Reaction = 0.35; break;
            case VehicleKind.Ambulance: v.Length = 5.6; v.Width = 2.1; v.Siren = true; v.Accel = 2.6; v.Reaction = 0.2; break;
            case VehicleKind.Parked: v.Length = 7; v.Width = 2.4; v.Hazard = true; v.Speed = 0; break;
        }
        v.Place();
        Vehicles.Add(v);
        return v;
    }

    /// <summary>Some drivers do not follow the code: each habit is rolled separately, more of them in chaotic traffic and at rush hour.</summary>
    private void AssignHabits(Vehicle v)
    {
        double p = HabitShare;
        if (p <= 0) return;
        bool Roll(double w) => _rng.NextDouble() < p * w;
        bool slow = v.Slow;
        if (Roll(0.35)) v.Habits |= Habit.RunsRed;
        if (Roll(0.8)) v.Habits |= Habit.RollingStop;
        if (Roll(0.9)) v.Habits |= Habit.NoSignal;
        if (!slow && Roll(0.7)) { v.Habits |= Habit.Speeder; v.SpeedFactor = 1.15 + _rng.NextDouble() * 0.2; v.CruiseFactor = Math.Max(v.CruiseFactor, 1.1); }
        if (!slow && Roll(0.6)) { v.Habits |= Habit.Tailgater; v.Headway = 0.6; v.MinGap = 1.2; }
        if (Roll(0.4)) v.Habits |= Habit.ForcesWay;
        if (!slow && Roll(0.5)) v.Habits |= Habit.CutsIn;
        if (!slow && !v.Heavy && Roll(0.35)) v.Habits |= Habit.IllegalOvertake;
        if (Roll(0.4)) { v.Habits |= Habit.Distracted; v.Reaction += 1.5 + _rng.NextDouble() * 1.5; }
        if (v.Kind is VehicleKind.Car or VehicleKind.Van && Roll(0.3)) v.Habits |= Habit.DoubleParks;
        // Erratic drivers: rare by day, twice as common at night.
        if (!slow && !v.Heavy && Roll(0.1 * (Darkness > 0.6 ? 2 : 1)))
        {
            v.Habits |= Habit.Erratic | Habit.NoSignal;
            v.SpeedFactor = Math.Max(v.SpeedFactor, 1.1 + _rng.NextDouble() * 0.25);
            v.Headway = Math.Min(v.Headway, 0.8);
            v.NextErraticAt = Time + 3 + _rng.NextDouble() * 10;
        }
    }

    private void SpawnAmbientPedestrian()
    {
        var cws = NearEdges().Where(e => e.HasCrosswalk).ToList();
        if (cws.Count == 0) return;
        var e = cws[_rng.Next(cws.Count)];
        var center = City.Nodes[e.A].Pos + e.Dir * e.CrosswalkS;
        double d = Vec2.Dist(center, Player.Pos);
        if (d < 45 || d > 250) return;
        var ped = MakePedestrian(e, _rng.Next(2) == 0, scenario: false);
        ped.Timer = -_rng.NextDouble() * 3;
        Pedestrians.Add(ped);
    }

    private Pedestrian MakePedestrian(Edge e, bool fromRightSide, bool scenario)
    {
        var center = City.Nodes[e.A].Pos + e.Dir * e.CrosswalkS;
        var r = e.Dir.Right;
        double side = e.Half + 1.0;
        var a = center + r * side;
        var b = center - r * side;
        if (!fromRightSide) (a, b) = (b, a);
        return new Pedestrian
        {
            Id = NewId(), Edge = e.Id, From = a, To = b, Pos = a, Scenario = scenario, OnCrosswalk = true,
            Color = _rng.Next(6), Child = e.School, Outfit = _rng.Next(6), Heading = (b - a).Normalized
        };
    }

    private void UpdatePedestrians(double dt)
    {
        foreach (var p in Pedestrians)
        {
            switch (p.State)
            {
                case PedState.Waiting:
                    // First to the edge of the pavement, then face the road and look.
                    if (p.Gait > 0 || Vec2.Dist(p.Pos, p.From) > 0.12)
                    {
                        if (!StepTowards(p, p.From, p.BasePace, dt, stop: true)) break;
                        p.Gait = 0;
                    }
                    if (p.From != p.To) TurnTo(p, (p.To - p.From).Normalized, dt);
                    p.Timer += dt;
                    if (p.Scenario)
                    {
                        var cw = (p.From + p.To) * 0.5;
                        var rel = cw - Player.Pos;
                        bool approaching = Vec2.Dot(rel, Player.Heading) > 0;
                        if ((approaching && rel.Length < p.TriggerDistance) || p.Timer > 30) p.State = PedState.Crossing;
                    }
                    else if (p.Timer > 0 && MayCross(p))
                    {
                        p.State = PedState.Crossing;
                        // Some of the reckless run across.
                        if (p.Reckless && p.Jaywalk && _rng.NextDouble() < 0.4) p.Pace = 2.6;
                        if (p.Jaywalk) NoteMistake(p, MistakeKind.Jaywalk, -1);
                    }
                    else if (p.Ambient && p.Timer > 40 && Vec2.Dist(p.Pos, Player.Pos) > 60) p.State = PedState.Done;
                    break;
                case PedState.Crossing:
                    if (p.Animal) p.Gait = p.Pace;
                    if (StepTowards(p, p.To, p.Pace, dt, stop: !p.Ambient && !p.Animal))
                    {
                        if (p.Ambient && p.ResumeEdge >= 0)
                        {
                            // Carry on along the pavement on the other side.
                            p.WalkEdge = p.ResumeEdge;
                            p.WalkSide = p.ResumeSide;
                            p.WalkDir = p.ResumeDir;
                            p.WalkS = p.ResumeS;
                            p.Edge = p.ResumeEdge;
                            p.Pace = p.BasePace;
                            p.Jaywalk = p.OnCrosswalk = false;
                            p.WaitLightNode = -1;
                            p.ResumeEdge = -1;
                            p.State = PedState.Walking;
                        }
                        else p.State = PedState.Done;
                    }
                    break;
                case PedState.Done:
                    WalkAway(p, dt);
                    break;
                case PedState.Walking:
                    UpdateWalker(p, dt);
                    if (Vec2.Dist(p.Pos, Player.Pos) > 150) p.State = PedState.Done;
                    break;
            }
        }
    }

    /// <summary>Distance the player still has to drive to reach a point (grid/Manhattan estimate).</summary>
    private double PlayerDistanceTo(Vec2 p) => Math.Abs(p.X - Player.Pos.X) + Math.Abs(p.Y - Player.Pos.Y);
}
