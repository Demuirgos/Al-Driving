namespace ElDriving.Sim;

/// <summary>The weather a drive can have. "Changing" moves between them during the drive.</summary>
public enum WeatherKind { Clear, Rain, Storm, Fog, Sand, Changing }

/// <summary>
/// Weather: rain, thunderstorms, fog and the sand-laden chergui wind. It changes what the driver sees (visibility),
/// how the tyres grip (a wet road, standing water, sand on the asphalt), side-wind gusts on open roads, how the other
/// road users behave (slower, longer gaps, lights on, fewer people walking) and what the examiner expects
/// (Décret 2-10-420 art. 11, 12: adapt the speed to the conditions; art. 50: lights when visibility is poor).
/// </summary>
public sealed partial class Simulation
{
    private Random? _wxRng;
    private WeatherKind _wxTarget = WeatherKind.Clear;
    private double _wxPhaseEnd, _nextFlash = double.MaxValue, _gustPhase1, _gustPhase2, _fogPhase;

    /// <summary>What the sky is doing now (for "Changing", the current phase).</summary>
    public WeatherKind Weather { get; private set; }
    /// <summary>Rain falling, 0..1 (1 = cloudburst).</summary>
    public double Precip { get; private set; }
    /// <summary>Fog density, 0..1.</summary>
    public double FogLevel { get; private set; }
    /// <summary>Sand and dust in the air, 0..1.</summary>
    public double Dust { get; private set; }
    /// <summary>Wind strength, 0..1.</summary>
    public double Wind { get; private set; }
    /// <summary>How wet the road is, 0..1: rises while it rains, dries slowly afterwards.</summary>
    public double Wetness { get; private set; }
    /// <summary>Time of the last lightning flash (thunderstorms), -1 if none yet.</summary>
    public double LightningAt { get; private set; } = -1;
    /// <summary>Direction the wind blows towards (radians, sim frame).</summary>
    public double WindAngle { get; private set; }
    /// <summary>Side force of the wind on the player now, m/s² (positive pushes to the right of the car).</summary>
    public double GustAcc { get; private set; }

    /// <summary>How far ahead a driver can see, metres (the weather alone; darkness is a separate matter).</summary>
    public double Visibility => 1 / (1 / 3000.0 + Precip / 230 + FogLevel / 55 + Dust / 85);

    /// <summary>True when visibility is poor enough that the law asks for dipped headlights (art. 50).</summary>
    public bool PoorVisibility => Visibility < 300 || Precip > 0.2;

    /// <summary>Grip of the tyres on the road (1 dry asphalt), at a given speed (standing water: aquaplaning).</summary>
    public double GripAt(double speed)
    {
        double g = 1 - 0.32 * Wetness - 0.17 * SandCover * (1 - 0.8 * Wetness) - Greasy;
        if (Precip > 0.55 && Wetness > 0.6)
        {
            double kmh = MathUtil.Kmh(Math.Abs(speed));
            g *= 1 - 0.5 * MathUtil.Clamp((kmh - Player.Profile.AquaKmh) / 45, 0, 1) * MathUtil.Clamp((Precip - 0.55) / 0.3, 0, 1);
        }
        return Math.Max(0.35, g);
    }

    /// <summary>Distance to stop from a speed with this grip: one second to react, then braking.</summary>
    public double StoppingDistance(double speed) => speed * 1.0 + speed * speed / (2 * 7.5 * GripAt(speed));

    private static (double precip, double fog, double dust, double wind) Targets(WeatherKind k) => k switch
    {
        WeatherKind.Rain => (0.42, 0.05, 0, 0.25),
        WeatherKind.Storm => (0.92, 0.1, 0, 0.75),
        WeatherKind.Fog => (0, 0.85, 0, 0.05),
        WeatherKind.Sand => (0, 0, 0.75, 0.95),
        _ => (0, 0, 0, 0.12)
    };

    private void InitWeather()
    {
        _wxRng = new Random(Config.Seed * 31 + 7);
        var kind = (WeatherKind)Math.Clamp(Config.Weather, 0, 5);
        WindAngle = _wxRng.NextDouble() * Math.PI * 2;
        _gustPhase1 = _wxRng.NextDouble() * 10; _gustPhase2 = _wxRng.NextDouble() * 10; _fogPhase = _wxRng.NextDouble() * 10;
        _dynamic = kind == WeatherKind.Changing;
        _wxTarget = _dynamic ? PickWeather(WeatherKind.Clear) : kind;
        _wxPhaseEnd = _dynamic ? PhaseLength(_wxTarget) * (0.4 + 0.6 * _wxRng.NextDouble()) : double.MaxValue;
        Weather = _wxTarget;
        var t = Targets(_wxTarget);
        _rPrecip = t.precip; _rFog = t.fog; _rDust = t.dust; Wind = t.wind;
        UpdateLocalWeather(1e9);
        Wetness = Precip > 0.05 ? 0.9 : 0;
        InitSurface();
        if (_wxTarget == WeatherKind.Storm) _nextFlash = 4 + _wxRng.NextDouble() * 8;
    }

    private void UpdateWeather(double dt)
    {
        var rng = _wxRng!;
        // Dynamic weather: spells of weather that suit the season and the hour.
        if (_dynamic)
        {
            // The sun burns the morning fog off before noon; the sand wind drops at night.
            if (_wxTarget == WeatherKind.Fog && Hour > 10.3 && Hour < 16 && _wxPhaseEnd > Time + 45) _wxPhaseEnd = Time + 45;
            if (_wxTarget == WeatherKind.Sand && (Hour > 21 || Hour < 7) && _wxPhaseEnd > Time + 60) _wxPhaseEnd = Time + 60;
        }
        if (Time > _wxPhaseEnd)
        {
            _wxTarget = _wxTarget != WeatherKind.Clear && rng.NextDouble() < 0.6 ? WeatherKind.Clear : PickWeather(_wxTarget);
            _wxPhaseEnd = Time + PhaseLength(_wxTarget);
            if (_wxTarget == WeatherKind.Storm) _nextFlash = Time + 6 + rng.NextDouble() * 8;
        }
        var (tp, tf, td, tw) = Targets(_wxTarget);
        // Showers come and go, fog lies in banks.
        if (tp > 0) tp = MathUtil.Clamp(tp * (0.8 + 0.3 * Math.Sin(Time / 23 + _gustPhase1)), 0, 1);
        if (tf > 0.3) tf = MathUtil.Clamp(tf * (0.75 + 0.3 * Math.Sin(Time / 17 + _fogPhase) + 0.1 * Math.Sin(Time / 5.3)), 0, 1);
        double k = 1 - Math.Exp(-dt / 18);   // fronts arrive over a quarter of a minute or so
        _rPrecip += (tp - _rPrecip) * k; _rFog += (tf - _rFog) * k; _rDust += (td - _rDust) * k; Wind += (tw - Wind) * k;
        UpdateLocalWeather(dt);
        Weather = Precip > 0.6 ? WeatherKind.Storm : Precip > 0.1 ? WeatherKind.Rain : FogLevel > 0.3 ? WeatherKind.Fog : Dust > 0.3 ? WeatherKind.Sand
            : _wxTarget is WeatherKind.Rain or WeatherKind.Storm && _rPrecip > 0.1 ? _wxTarget : WeatherKind.Clear;

        NoteWeatherChange();

        // The road wets within a minute of rain; it takes several to dry (faster in the sun and the wind).
        if (Precip > 0.05) Wetness += (1 - Wetness) * (1 - Math.Exp(-dt * Precip / 20));
        else Wetness = Math.Max(0, Wetness - dt * (1 - 0.6 * Darkness + Wind) / 400);

        UpdateSurface(dt);

        // Lightning in a thunderstorm.
        if (Precip > 0.7 && Time > _nextFlash)
        {
            LightningAt = Time;
            _nextFlash = Time + 7 + rng.NextDouble() * 18;
        }
        else if (Precip <= 0.7 && _nextFlash < Time) _nextFlash = Time + 5;

        // Gusts: two slow waves and a quick one; felt on open roads, not between the buildings of a town.
        WindAngle += dt * 0.002;
        double gust = 0.55 * Math.Sin(Time * 0.31 + _gustPhase1) + 0.3 * Math.Sin(Time * 0.83 + _gustPhase2) + 0.15 * Math.Sin(Time * 2.3);
        gust = Math.Max(0, gust + 0.25);
        double exposure = CurrentZone == Zone.City ? 0.25 : 1;
        var wind = Vec2.FromAngle(WindAngle);
        double side = Vec2.Dot(wind, Player.Heading.Right);
        GustAcc = Wind * Wind * gust * exposure * side * 1.1;
    }

    private bool _dynamic;
    private WeatherKind _notedWeather = (WeatherKind)(-1);
    private double _weatherSince, _weatherNotedAt = -99;

    /// <summary>When the weather turns (and stays turned for a few seconds), the examiner says what it changes.</summary>
    private void NoteWeatherChange()
    {
        if (_notedWeather == (WeatherKind)(-1)) { _notedWeather = Weather; return; }
        if (Weather == _notedWeather) { _weatherSince = Time; return; }
        if (Time - _weatherSince < 6 || Time - _weatherNotedAt < 40) return;
        var was = _notedWeather;
        _notedWeather = Weather; _weatherNotedAt = Time;
        var (title, detail) = Weather switch
        {
            WeatherKind.Rain => ("It has started to rain", "Headlights on, more distance, gentler braking: the first minutes of rain, with oil and dust on the road, are the most slippery."),
            WeatherKind.Storm => ("A thunderstorm is breaking", "Heavy rain: slow down well below the limit, double your distance and beware of standing water."),
            WeatherKind.Fog => ("Fog ahead", "Dipped headlights, and a speed at which you can stop within the distance you can see."),
            WeatherKind.Sand => ("A sand wind is rising", "Visibility drops and gusts push the car on open roads: lights on, slow down, hold the wheel firmly."),
            _ => was is WeatherKind.Rain or WeatherKind.Storm
                ? ("The rain has stopped", "The road stays wet and slippery for a while yet.")
                : ("The weather is clearing", "Visibility is coming back. Adapt your speed to the road again.")
        };
        AddEvent(new DriveEvent(Time, Severity.Info, "weather-change", title, detail, "speed"));
    }
    // The weather over the region; Precip, FogLevel and Dust are what it does where the player is.
    private double _rPrecip, _rFog, _rDust;
    private double _zFog = 1, _zDust = 1, _zRain = 1;

    /// <summary>
    /// The same weather is not the same everywhere: fog lies thicker in the countryside and in banks, thins out over
    /// the warm town; low cloud sits on the mountains, which also catch more rain; sand blows harder across open land.
    /// </summary>
    private void UpdateLocalWeather(double dt)
    {
        var p = Player.Pos;
        double bank = 1 + 0.3 * Math.Sin(p.X / 310 + _fogPhase) * Math.Sin(p.Y / 270 + _gustPhase1);
        var (zf, zd, zr) = CurrentZone switch
        {
            Zone.City => (0.7, 0.8, 1.0),
            Zone.Rural => (1.15 * bank, 1.15, 1.0),
            Zone.Mountain => (1.35 * bank, 0.6, 1.2),
            _ => (1.0 * bank, 1.1, 1.0)
        };
        double k = 1 - Math.Exp(-dt / 8);
        _zFog += (zf - _zFog) * k; _zDust += (zd - _zDust) * k; _zRain += (zr - _zRain) * k;
        Precip = Math.Min(1, _rPrecip * _zRain);
        FogLevel = Math.Min(1, _rFog * _zFog);
        Dust = Math.Min(1, _rDust * _zDust);
    }

    /// <summary>What the sky does next, by season and hour: winter rain and dawn fog, summer chergui, autumn storms.</summary>
    private WeatherKind PickWeather(WeatherKind now)
    {
        double h = Hour;
        var (rain, storm, fog, sand) = Season switch
        {
            Season.Winter => (0.34, 0.08, 0.24, 0.02),
            Season.Spring => (0.24, 0.1, 0.12, 0.08),
            Season.Summer => (0.03, 0.06, 0.08, 0.24),
            _ => (0.22, 0.17, 0.14, 0.06)
        };
        fog *= h < 9.5 || h >= 21 ? 2.4 : h > 11 && h < 17 ? 0.2 : 1;
        storm *= h >= 13 && h <= 20 ? 1.8 : 0.6;
        sand *= h >= 11 && h <= 18 ? 1.6 : 0.3;
        if (now == WeatherKind.Rain) storm *= 1.5;   // showers build into a storm, or ease off
        double clear = Math.Max(0.15, 1 - rain - storm - fog - sand);
        double r = _wxRng!.NextDouble() * (clear + rain + storm + fog + sand);
        if ((r -= clear) < 0) return WeatherKind.Clear;
        if ((r -= rain) < 0) return WeatherKind.Rain;
        if ((r -= storm) < 0) return WeatherKind.Storm;
        if ((r -= fog) < 0) return WeatherKind.Fog;
        return WeatherKind.Sand;
    }

    /// <summary>How long a spell lasts, seconds of driving (the clock runs 24 times faster: two minutes ≈ an hour).</summary>
    private double PhaseLength(WeatherKind k) => (k == WeatherKind.Clear ? 100 : 110) + _wxRng!.NextDouble() * 140;

    /// <summary>Speed (m/s) at which an AI driver can still stop within what they can see.</summary>
    private double VisibilitySpeed()
    {
        double vis = Visibility * 0.85;
        return vis > 1500 ? double.MaxValue : -4 + Math.Sqrt(16 + 8 * vis);
    }

    /// <summary>How the weather changes an AI driver's chosen speed (careless drivers care less).</summary>
    private double AiWeatherSpeed(Vehicle v, double target)
    {
        double careless = (v.Habits & (Habit.Speeder | Habit.Erratic)) != 0 ? 0.4 : 1;
        double f = 1 - careless * (0.08 * Wetness + 0.14 * Precip + 0.12 * Dust);
        target *= f;
        double vis = VisibilitySpeed();
        if (vis < double.MaxValue) target = Math.Min(target, vis * (careless < 1 ? 1.25 : 1));
        return target;
    }

    /// <summary>A wet road or poor visibility: the examiner wants a longer gap.</summary>
    private bool WetOrMisty => Wetness > 0.4 || Visibility < 300;

    /// <summary>Longer gaps on a wet road or in fog.</summary>
    private double HeadwayFactor => 1 + 0.5 * Wetness + 0.4 * FogLevel + 0.3 * Dust;

    // ------------------------------------------------------------------ the examiner

    private double _visSpeedTime, _wetSpeedTime;
    private bool _weatherPraised;

    /// <summary>Art. 11, 12: a speed you can stop from within what you can see, and a speed that suits a wet road.</summary>
    private void JudgeWeather(double dt, double speed)
    {
        if (Nav.Edge < 0) return;
        double kmh = MathUtil.Kmh(speed);
        double vis = Visibility, stop = StoppingDistance(speed);
        if (vis < 400 && speed > 5 && stop > vis * 0.9) _visSpeedTime += dt;
        else _visSpeedTime = Math.Max(0, _visSpeedTime - dt);
        if (_visSpeedTime > 3)
        {
            _visSpeedTime = -15;
            string what = FogLevel > 0.4 ? "fog" : Dust > 0.4 ? "sand wind" : "rain";
            Fault("weather-speed", Severity.Serious, $"Too fast for the visibility ({kmh:0} km/h in {what}, about {vis:0} m visible)",
                $"At {kmh:0} km/h you need about {stop:0} m to stop on this road, but you can only see about {vis:0} m. Slow down until you could stop within the distance you can see.",
                "speed", 20);
        }

        // Standing water: above ~90 km/h the tyres start to float (aquaplaning).
        bool standing = Precip > 0.55 && Wetness > 0.6;
        if (standing && kmh > 90) _wetSpeedTime += dt; else _wetSpeedTime = Math.Max(0, _wetSpeedTime - dt);
        if (_wetSpeedTime > 4)
        {
            _wetSpeedTime = -20;
            Fault("wet-speed", Severity.Minor, $"Too fast for a flooded road ({kmh:0} km/h)",
                "In heavy rain there is water standing on the road: above about 90 km/h the tyres can lose contact with the asphalt (aquaplaning). Ease off well below the limit.",
                "speed", 30);
        }

        if (!_weatherPraised && (vis < 400 || Wetness > 0.5) && Time > 60 && _visSpeedTime <= 0 && _wetSpeedTime <= 0 && speed > 5
            && !Events.Any(e => e.Code is "weather-speed" or "wet-speed" or "no-lights"))
        {
            _weatherPraised = true;
            Pass("weather", "Speed adapted to the weather", "Slower on a wet road and in poor visibility, with a longer gap: exactly what the conditions require.", "speed");
        }
    }

    /// <summary>Weather label for the HUD and the report.</summary>
    public static string WeatherLabel(WeatherKind k) => k switch
    {
        WeatherKind.Rain => "🌧️ Rain",
        WeatherKind.Storm => "⛈️ Thunderstorm",
        WeatherKind.Fog => "🌫️ Fog",
        WeatherKind.Sand => "🌪️ Sand wind (chergui)",
        WeatherKind.Changing => "🌦️ Dynamic",
        _ => "☀️ Clear"
    };
}
