namespace ElDriving.Sim;

// Main beam and hazard warning lights: what the examiner watches besides dipped headlights (Simulation.Eval.cs, CheckLights).
public sealed partial class Simulation
{
    private double _dazzleTime, _hazardMovingTime, _noHazardTime, _beamOffAt = -99;
    private bool _dipPraised, _hazardPraised, _wasMainBeam;

    /// <summary>Main beam (T) must be dipped for oncoming traffic and for the vehicle you follow (art. 51).</summary>
    private void CheckMainBeam(double dt)
    {
        if (_wasMainBeam && !Player.MainBeam) _beamOffAt = Time;
        _wasMainBeam = Player.MainBeam;

        var dazzled = Dazzled();
        if (dazzled is not null && !Player.MainBeam && !_dipPraised && Time - _beamOffAt < 4 && Darkness >= 0.5)
        {
            _dipPraised = true;
            Pass("dip", "Dipped for the other driver", "Main beam dazzles: you switched to dipped headlights in time.", "weather");
        }
        if (!Player.MainBeam || Darkness < 0.5 || dazzled is null) { _dazzleTime = 0; return; }

        _dazzleTime += dt;
        if (_dazzleTime > 2.5)
            Fault("dazzle", Severity.Minor,
                dazzled == true ? "Main beam towards oncoming traffic" : "Main beam on the vehicle ahead",
                "Main beam dazzles other drivers. Dip it (T) when someone comes towards you, and when you follow another vehicle (art. 51).",
                "weather", 20);
    }

    /// <summary>True: an oncoming vehicle would be dazzled; false: the one ahead in your direction; null: nobody.</summary>
    private bool? Dazzled()
    {
        var fwd = Player.Heading;
        bool? found = null;
        foreach (var v in Vehicles)
        {
            if (v.Kind == VehicleKind.Parked || v.Done) continue;
            var rel = v.Pos - Player.Pos;
            double ahead = Vec2.Dot(rel, fwd), side = Math.Abs(Vec2.Cross(fwd, rel));
            if (ahead < 2 || side > 10 + ahead * 0.08) continue;
            double facing = Vec2.Dot(v.Heading, fwd);
            if (facing < -0.6 && ahead < 160) return true;
            if (facing > 0.6 && ahead < 60) found = false;
        }
        return found;
    }

    /// <summary>
    /// Hazard warning lights (K): on when the car is stopped and is a danger (a breakdown, after a collision), not left on
    /// while driving normally.
    /// </summary>
    private void CheckHazards(double dt, double speed)
    {
        bool stranded = Player.Disabled || (Player.EngineFailed && speed < 0.5) || (CurrentZone == Zone.Motorway && speed < 0.5 && Nav.InNode < 0 && Time > 20);
        if (stranded && !Player.Hazard)
        {
            _noHazardTime += dt;
            if (_noHazardTime > 6)
                Fault("no-hazard", Severity.Minor, "Hazard lights off while stranded",
                    "A vehicle stopped where it is a danger must warn the others: hazard warning lights (K), then the triangle, and everyone behind the barrier.",
                    "emergency", 45);
        }
        else _noHazardTime = 0;
        if (stranded && Player.Hazard && !_hazardPraised)
        {
            _hazardPraised = true;
            Pass("hazard", "Hazard lights on", "The others are warned that your vehicle is stopped.", "emergency");
        }

        // A few seconds while slowing for a queue are right; minutes at speed are not.
        if (Player.Hazard && speed > 8) _hazardMovingTime += dt; else _hazardMovingTime = 0;
        if (_hazardMovingTime > 15)
            Fault("hazard-moving", Severity.Minor, "Hazard lights left on while driving",
                "Hazard warning lights are for a stopped vehicle that is a danger, or briefly to warn of a sudden queue. Switch them off (K) once you drive on normally.",
                "emergency", 60);
    }
}
