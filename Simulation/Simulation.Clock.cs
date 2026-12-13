namespace ElDriving.Sim;

public enum Season { Winter, Spring, Summer, Autumn }

/// <summary>
/// The clock and the calendar: hour, day of the week, season, and how dark it is. Sunrise and sunset move with
/// the season (Moroccan legal time); the renderer gets a "solar hour" so its sky matches.
/// </summary>
public sealed partial class Simulation
{
    /// <summary>Starting hour of each time-of-day choice: morning rush, midday, evening rush, Sunday morning, night.</summary>
    private static readonly double[] StartHours = { 8.0, 13.0, 18.0, 9.5, 22.5 };

    /// <summary>With the day–night cycle on, one real minute is this many minutes on the clock.</summary>
    public const double ClockRate = 24;

    private double? _startHour;
    private int? _startDay;
    private Season? _season;

    /// <summary>Hour the drive starts at. "Any time" (TimeOfDay 5) picks one from the seed, mostly in the day.</summary>
    public double StartHour => _startHour ??= Config.TimeOfDay is >= 0 and < 5
        ? StartHours[Config.TimeOfDay]
        : PickStartHour();

    private double PickStartHour()
    {
        var r = new Random(Config.Seed * 131 + 5);
        double x = r.NextDouble();
        // 70 % daytime (7–19 h), 20 % evening (19–23 h), 10 % night or dawn.
        return x < 0.7 ? 7 + r.NextDouble() * 12 : x < 0.9 ? 19 + r.NextDouble() * 4 : (23 + r.NextDouble() * 7.5) % 24;
    }

    /// <summary>Day of the week the drive starts on, 0 = Monday … 6 = Sunday.</summary>
    public int StartDay => _startDay ??= Config.TimeOfDay == 3 ? 6
        : Config.Day is >= 1 and <= 7 ? Config.Day - 1
        : new Random(Config.Seed * 977 + 3).Next(7);

    /// <summary>Season of the drive (Config.Season: 0 from the seed, 1 winter … 4 autumn).</summary>
    public Season Season => _season ??= Config.Season is >= 1 and <= 4 ? (Season)(Config.Season - 1)
        : (Season)new Random(Config.Seed * 613 + 11).Next(4);

    private double ClockHours => StartHour + (Config.DayNight ? Time * ClockRate / 3600 : 0);

    /// <summary>Hour of the day, 0..24.</summary>
    public double Hour => (ClockHours % 24 + 24) % 24;

    /// <summary>Day of the week now (the clock may pass midnight), 0 = Monday … 6 = Sunday.</summary>
    public int Weekday => (StartDay + (int)Math.Floor(ClockHours / 24)) % 7;

    public bool Friday => Weekday == 4;
    public bool Saturday => Weekday == 5;
    private bool Sunday => Weekday == 6;
    public bool Weekend => Weekday >= 5;

    public static readonly string[] DayNames = { "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday" };

    /// <summary>Sunrise and sunset by season, hours of legal time.</summary>
    public (double rise, double set) SunTimes => Season switch
    {
        Season.Winter => (8.2, 18.6),
        Season.Spring => (7.0, 19.9),
        Season.Summer => (6.4, 20.7),
        _ => (7.5, 19.2)
    };

    // The renderer's sky keyframes put sunrise at 5.7 h and sunset at 19.9 h.
    private const double RefRise = 6.3, RefSet = 19.5;   // on the sky's own clock: the sun is just up, about half light

    /// <summary>The hour as the sky shows it: the real hour stretched so that sunrise and sunset land where the sky expects them.</summary>
    public double SolarHour
    {
        get
        {
            var (rise, set) = SunTimes;
            double h = Hour;
            if (h >= rise && h <= set) return RefRise + (h - rise) / (set - rise) * (RefSet - RefRise);
            double night = 24 - (set - rise), refNight = 24 - (RefSet - RefRise);
            double into = h > set ? h - set : h + 24 - set;
            return (RefSet + into / night * refNight) % 24;
        }
    }

    /// <summary>0 in daylight, 1 at night, in between at dawn and dusk.</summary>
    public double Darkness => DarknessAt(SolarHour);

    public static double DarknessAt(double h)
    {
        if (h < 5.3 || h > 20.7) return 1;
        if (h < 7.2) return 1 - (h - 5.3) / 1.9;
        if (h > 18.6) return (h - 18.6) / 2.1;
        return 0;
    }

    private static double Bell(double h, double centre, double width)
    {
        double d = Math.Abs(h - centre); d = Math.Min(d, 24 - d);
        return Math.Exp(-d * d / (2 * width * width));
    }

    /// <summary>How much of a rush hour it is (0..1): morning around 8 h, evening around 18 h, on working days.</summary>
    private double RushLevel => Weekend ? 0 : Math.Max(Bell(Hour, 8, 1.1) * (Friday ? 0.9 : 1), Bell(Hour, 18, 1.3));

    private bool Rush => RushLevel > 0.5;
}
