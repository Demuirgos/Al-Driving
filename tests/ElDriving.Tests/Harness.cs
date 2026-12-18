using ElDriving.Sim;

namespace ElDriving.Tests;

/// <summary>Builds drives and runs them without a renderer, the way the page's render loop would.</summary>
internal static class Harness
{
    public const double Step = 1 / 30.0;

    /// <summary>A trip in town by day in clear weather, ordinary traffic, no parking at the end.</summary>
    public static DriveConfig Town(int seed, int behaviour = 0, int traffic = 1) => new()
    {
        Seed = seed, Tour = false, TimeOfDay = 1, Day = 2, Season = 2, Weather = 0, Parking = 0,
        Behaviour = behaviour, Traffic = traffic, DayNight = false, LiveFeedback = true, ExaminerTasks = false
    };

    /// <summary>Runs the autopilot for up to <paramref name="seconds"/> of simulated time (or to the destination).</summary>
    public static Simulation Autopilot(DriveConfig config, double seconds, bool examiner = false)
    {
        config.ExaminerTasks |= examiner;
        var sim = new Simulation(config) { Autopilot = true };
        Run(sim, seconds, (_, _) => (InputKeys.None, default));
        return sim;
    }

    /// <summary>Runs the drive with the inputs a script gives, tick by tick.</summary>
    public static void Run(Simulation sim, double seconds, Func<Simulation, double, (InputKeys keys, DriveAxes axes)> input)
    {
        double end = sim.Time + seconds;
        while (sim.Time < end && !sim.Finished)
        {
            var (k, a) = input(sim, sim.Time);
            sim.Tick(Step, k, a);
        }
    }

    public static string Describe(IEnumerable<DriveEvent> events) =>
        string.Join("\n", events.Select(e => $"  {e.Time,7:0.0}s {e.Severity,-11} {e.Code,-20} {e.Title}"));
}
