namespace ElDriving.Sim;

/// <summary>
/// A breakdown and what the driver must do about it (Art. 52–54, 153): hazard lights, pulled in out of the traffic,
/// the warning triangle set far enough back; and the lamps that go with it: the headlight flash (Art. 44) and the fog
/// lamps (Art. 50).
/// </summary>
public sealed partial class Simulation
{
    /// <summary>Where the warning triangle stands (x, y, facing), if it is out.</summary>
    public (Vec2 Pos, double Angle)? Triangle { get; private set; }

    /// <summary>The breakdown being dealt with, if any (for the HUD and the scenario).</summary>
    public bool BrokenDown => Player.EngineFailed;

    private double _flashHeld, _flashUsedAt = -99, _fogOnTime;
    private bool _flashPraised, _fogPraised;
    private double _strandedSince = -1, _triangleNeededBy = -1;
    private bool _breakdownPlaceJudged, _triangleJudged;
    private double _repairAt = -1;
    private Vec2 _breakdownStop;

    /// <summary>Keys for the lamps and the triangle (called from Tick, after the other switches).</summary>
    private void UpdateDriverAids(double dt, InputKeys keys, InputKeys pressed)
    {
        bool flash = keys.HasFlag(InputKeys.Flash);
        if (flash && !Player.Flash) _flashUsedAt = Time;
        Player.Flash = flash;
        if (pressed.HasFlag(InputKeys.Fog)) Player.FogLamps = !Player.FogLamps;
        if (pressed.HasFlag(InputKeys.Triangle)) ToggleTriangle();
        JudgeFlash(dt);
        JudgeFogLamps(dt);
    }

    // ------------------------------------------------------------------ Art. 44: the headlight flash

    private void JudgeFlash(double dt)
    {
        // A flash is a flash: held on, it dazzles like main beam.
        _flashHeld = Player.Flash ? _flashHeld + dt : 0;
        if (_flashHeld > 3 && Dazzled() is not null)
            Fault("flash-held", Severity.Minor, "Held the headlight flash on the oncoming traffic",
                "A warning flash is short: one or two blinks (Y). Held on, it dazzles the drivers coming the other way like main beam.", "weather", 30);
        // Used to warn, where the horn should keep quiet: at night, or out of town to tell the driver ahead you are overtaking.
        if (!_flashPraised && Player.Flash && _flashHeld < 0.1 && (Darkness >= 0.5 || CurrentZone != Zone.City) && FlashUseful())
        {
            _flashPraised = true;
            Pass("flash", "Warned with a flash of the headlights",
                "At night and out of town a brief flash of the headlights, not the horn, tells the driver ahead or the one at the junction that you are there.", "weather");
        }
    }

    /// <summary>Somebody ahead who could do with the warning: a vehicle about to be overtaken, or one waiting at the junction ahead.</summary>
    private bool FlashUseful()
    {
        var hd = Player.Heading;
        foreach (var v in Vehicles)
        {
            var rel = v.Pos - Player.Pos;
            double ahead = Vec2.Dot(rel, hd), side = Math.Abs(Vec2.Dot(rel, hd.Right));
            if (ahead > 4 && ahead < 70 && side < 12) return true;
        }
        return false;
    }

    // ------------------------------------------------------------------ Art. 50: fog lamps

    private void JudgeFogLamps(double dt)
    {
        double vis = Visibility;
        if (Player.FogLamps && vis > 150 && Precip < 0.5) _fogOnTime += dt; else _fogOnTime = 0;
        if (_fogOnTime > 10)
        {
            _fogOnTime = -20;
            Fault("fog-lamps", Severity.Minor, "Fog lamps on in clear weather",
                "Fog lamps, the rear one above all, are only for fog, falling snow or very heavy rain. In clear weather they dazzle the driver behind: switch them off (U).",
                "weather", 60);
        }
        if (!_fogPraised && Player.FogLamps && vis < 100)
        {
            _fogPraised = true;
            Pass("fog-lamps-on", "Fog lamps on in the fog",
                "With visibility under 100 m, the fog lamps front and rear help the others see you in time.", "weather");
        }
    }

    // ------------------------------------------------------------------ Art. 52–54, 153: the breakdown

    /// <summary>The engine dies where it is: the learner has the momentum left to get out of the traffic.</summary>
    private void BreakDown()
    {
        Player.EngineFailed = true;
        Player.Throttle = 0;
        _strandedSince = -1; _breakdownPlaceJudged = _triangleJudged = false; _repairAt = -1; _triangleNeededBy = -1;
        AddEvent(new DriveEvent(Time, Severity.Info, "breakdown", "Breakdown: the engine has cut out",
            CurrentZone == Zone.Motorway
                ? "Hazard lights on (K), coast onto the hard shoulder as far right as you can, then set the warning triangle (I) at least 100 m behind and wait behind the barrier."
                : "Hazard lights on (K), coast in to the right, out of the traffic and away from a bend, a crest, a bridge or a tunnel, then set the warning triangle (I) at least 30 m behind.",
            "emergency"));
    }

    /// <summary>Stranded: broken down or too damaged to drive, and stopped.</summary>
    private bool Stranded => (Player.EngineFailed || Player.Disabled) && Player.Speed < 0.3;

    /// <summary>The driver walks back with the triangle and sets it down; or fetches it before driving on.</summary>
    private void ToggleTriangle()
    {
        if (Triangle is { } t)
        {
            if (Player.Speed > 0.3) return;
            Triangle = null;
            AddEvent(new DriveEvent(Time, Severity.Info, "triangle-up", "Warning triangle picked up", "Put it back in the boot before you drive on.", "emergency"));
            return;
        }
        if (Player.Speed > 0.3 || !(Player.EngineFailed || Player.Disabled)) return;
        double back = CurrentZone == Zone.Motorway ? 100 : 30;
        var hd = Player.Heading;
        // Along the road behind, on the right-hand edge of the lane the car stands in.
        var at = Player.Pos - hd * back;
        if (Nav.Edge >= 0)
        {
            var e = City.Edges[Nav.Edge];
            var dir = Nav.TravelDir;
            double s = Nav.S - back;
            var from = City.Nodes[Nav.From].Pos;
            if (s > 0) at = from + dir * s + dir.Right * Math.Clamp(Nav.LatOwn, -e.Half, e.Half);
        }
        Triangle = (at, hd.Angle + Math.PI);
        if (!_triangleJudged && Stranded)
        {
            _triangleJudged = true;
            Pass("triangle", "Set the warning triangle",
                $"The triangle stands about {back:0} m behind the vehicle, where the traffic sees it in time to slow down and move out.", "emergency");
        }
        if (Player.EngineFailed && _repairAt < 0) _repairAt = Time + 25;
    }

    /// <summary>The procedure, judged while the engine is dead (and the clean-up afterwards).</summary>
    private void JudgeBreakdown(double dt)
    {
        // Driving off with the triangle still on the road.
        if (Triangle is { } t && !Stranded && Player.Speed > 3 && Vec2.Dist(t.Pos, Player.Pos) > 60)
        {
            Triangle = null;
            Fault("triangle-left", Severity.Minor, "Left the warning triangle on the road",
                "Pick the triangle up (I) and put it away before driving on: left behind, it is an obstacle and it warns of nothing.", "emergency", 30);
        }
        if (!(Player.EngineFailed || Player.Disabled)) { _strandedSince = -1; return; }
        if (!Stranded) return;
        if (_strandedSince < 0) { _strandedSince = Time; _breakdownStop = Player.Pos; }
        double still = Time - _strandedSince;

        // Where the vehicle came to rest.
        if (!_breakdownPlaceJudged && still > 2 && Nav.Edge >= 0 && Nav.InNode < 0 && Player.EngineFailed)
        {
            _breakdownPlaceJudged = true;
            var e = City.Edges[Nav.Edge];
            bool motorway = OneOfMotorway(e);
            bool clear = motorway
                ? Nav.LatOwn > e.LaneOff + City.LaneWidth / 2
                : Nav.LatOwn > 0 && e.Half - (Nav.LatOwn + Player.Width / 2) < 0.8 || Nav.Surface == Surface.Sidewalk;
            string? danger = DangerousStopPlace(e);
            if (!clear)
                Fault("breakdown-lane", Severity.Serious, "Broke down in the traffic lane",
                    motorway ? "As soon as the engine dies, signal right and use the momentum left to coast onto the hard shoulder, as far right as possible."
                             : "As soon as the engine dies, signal right and use the momentum left to coast in to the kerb or the verge, out of the traffic.",
                    "emergency", 60);
            else if (danger != null)
                Fault("breakdown-place", Severity.Minor, $"Came to rest {danger}",
                    "Where you can still choose, coast on past the bend, the crest, the bridge or the tunnel: stopped there, you are seen too late.", "emergency", 60);
            else
                Pass("breakdown-pulled-over", "Got the broken-down vehicle out of the traffic",
                    motorway ? "You coasted onto the hard shoulder." : "You coasted in to the edge of the road, out of the traffic and where you can be seen.", "emergency");
        }

        // The triangle within the minute (Art. 54).
        if (_triangleNeededBy < 0) _triangleNeededBy = Time + 45;
        if (!_triangleJudged && Triangle == null && Time > _triangleNeededBy)
        {
            _triangleJudged = true;
            Fault("no-triangle", Severity.Minor, "No warning triangle behind the broken-down vehicle",
                "A vehicle stopped on the road by a breakdown must be signalled with the warning triangle (I), at least 30 m behind it (100 m on the motorway), as well as the hazard lights.",
                "emergency", 60);
            if (Player.EngineFailed && _repairAt < 0) _repairAt = Time + 20;
        }

        // The breakdown service gets it going again.
        if (Player.EngineFailed && _repairAt > 0 && Time > _repairAt)
        {
            Player.EngineFailed = false;
            if (Player.Transmission != Transmission.Clutch) { Player.Stalled = false; Player.Rpm = Player.Profile.IdleRpm; }
            AddEvent(new DriveEvent(Time, Severity.Info, "repaired", "The engine runs again",
                Triangle != null
                    ? "Pick up the warning triangle (I), switch off the hazard lights (K), then signal, check your mirror and blind spot, and rejoin when it is clear."
                    : "Switch off the hazard lights (K), then signal, check your mirror and blind spot, and rejoin when it is clear.",
                "emergency"));
        }
    }

    /// <summary>A place where a stopped vehicle is seen too late (Art. 47), described for a fault title, or null.</summary>
    private string? DangerousStopPlace(Edge e)
    {
        if (Nav.InNode >= 0) return null;
        double inner = Nav.S, outer = e.Length - Nav.S;
        if (e.Tunnel && inner > City.PortalS - 4 && outer > City.PortalS - 4) return "in a tunnel";
        if (e.Structure is Structure.Bridge or Structure.Viaduct) return "on a bridge";
        if (e.Zone != Zone.City)
        {
            var toward = City.Nodes[Nav.Toward]; var from = City.Nodes[Nav.From];
            if (toward.Bend && Nav.DistToBox < 40 || from.Bend && Nav.S - from.Box < 25) return "close to a bend";
            if (OnCrest()) return "on the crest of a hill";
        }
        if (City.LevelCrossing(e) && Math.Abs(Nav.S - e.Length / 2) < 25) return "on the approach to a level crossing";
        return null;
    }

    /// <summary>The road falls away both ways from here: nobody coming over the top sees what is on it.</summary>
    private bool OnCrest()
    {
        var hd = Nav.TravelDir;
        double h = City.HeightAt(Player.Pos, hd), a = City.HeightAt(Player.Pos + hd * 40, hd), b = City.HeightAt(Player.Pos - hd * 40, hd);
        return h > a + 1.2 && h > b + 1.2;
    }
}
