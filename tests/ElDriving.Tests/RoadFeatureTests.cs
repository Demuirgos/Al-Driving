using ElDriving.Sim;
using Xunit;
using Xunit.Abstractions;

namespace ElDriving.Tests;

/// <summary>The breakdown procedure, the drills added with it, cyclists and the ghost run, driven headless.</summary>
public sealed class RoadFeatureTests(ITestOutputHelper output)
{
    private static DriveConfig DrillConfig(string id, int seed) => new() { Seed = seed, Drill = id, LiveFeedback = true };

    [Fact]
    public void Breakdown_drill_judges_hazards_triangle_and_repair()
    {
        var sim = new Simulation(DrillConfig("breakdown", 11)) { Autopilot = true };
        while (!sim.Player.EngineFailed && !sim.Finished && sim.Time < 400) sim.Tick(Harness.Step, InputKeys.None);
        output.WriteLine(Harness.Describe(sim.Events));
        Assert.True(sim.Player.EngineFailed, "the engine never cut out");
        Assert.Contains(sim.Events, e => e.Code == "breakdown");

        // The learner takes over: hazards on, brakes to a stop, sets the triangle, waits for the repair.
        sim.Autopilot = false;
        sim.Tick(Harness.Step, InputKeys.Hazard);
        Harness.Run(sim, 15, (s, _) => (s.Player.Speed > 0.2 ? InputKeys.Down : InputKeys.Brake, default));
        Assert.True(sim.Player.Speed < 0.3, "did not stop");
        sim.Tick(Harness.Step, InputKeys.Brake | InputKeys.Triangle);
        Assert.NotNull(sim.Triangle);
        Harness.Run(sim, 40, (_, _) => (InputKeys.Brake, default));
        output.WriteLine(Harness.Describe(sim.Events));
        Assert.Contains(sim.Events, e => e.Code == "hazard");
        Assert.Contains(sim.Events, e => e.Code == "triangle");
        Assert.Contains(sim.Events, e => e.Code == "repaired");
        Assert.False(sim.Player.EngineFailed);
        Assert.DoesNotContain(sim.Events, e => e.Code == "no-triangle");
    }

    [Fact]
    public void Breakdown_without_a_triangle_is_marked()
    {
        var sim = new Simulation(DrillConfig("breakdown", 11)) { Autopilot = true };
        while (!sim.Player.EngineFailed && !sim.Finished && sim.Time < 400) sim.Tick(Harness.Step, InputKeys.None);
        Assert.True(sim.Player.EngineFailed);
        sim.Autopilot = false;
        Harness.Run(sim, 80, (s, _) => (s.Player.Speed > 0.2 ? InputKeys.Down : InputKeys.Brake, default));
        output.WriteLine(Harness.Describe(sim.Events));
        Assert.Contains(sim.Events, e => e.Code == "no-triangle");
        Assert.Contains(sim.Events, e => e.Code == "no-hazard");
    }

    [Fact]
    public void Fog_lamps_in_clear_weather_are_marked()
    {
        var sim = new Simulation(Harness.Town(5)) { Autopilot = true };
        Harness.Run(sim, 5, (_, _) => (InputKeys.None, default));
        sim.Autopilot = false;
        sim.Tick(Harness.Step, InputKeys.Fog);
        Assert.True(sim.Player.FogLamps);
        Harness.Run(sim, 15, (_, _) => (InputKeys.Brake, default));
        Assert.Contains(sim.Events, e => e.Code == "fog-lamps");
    }

    [Theory]
    [InlineData("hill-start", 3)]
    [InlineData("reverse-corner", 3)]
    public void New_drills_build_and_run(string id, int seed)
    {
        var sim = new Simulation(DrillConfig(id, seed)) { Autopilot = true };
        Harness.Run(sim, 180, (_, _) => (InputKeys.None, default));
        output.WriteLine($"{id}: done {sim.DrillDone}, t {sim.Time:0}");
        output.WriteLine(Harness.Describe(sim.Events));
        Assert.NotNull(sim.Drill);
        Assert.NotEmpty(sim.FrameBytes());
        if (id == "reverse-corner") Assert.Contains(sim.Events, e => e.Code == "reverse-asked");
    }

    [Fact]
    public void Hill_start_on_request_is_counted()
    {
        var sim = new Simulation(DrillConfig("hill-start", 3)) { Autopilot = true };
        while (!sim.Events.Any(e => e.Code == "hill-ask") && !sim.Finished && sim.Time < 300) sim.Tick(Harness.Step, InputKeys.None);
        Assert.Contains(sim.Events, e => e.Code == "hill-ask");
        sim.Autopilot = false;
        Harness.Run(sim, 8, (s, _) => (s.Player.Speed > 0.1 ? InputKeys.Down : InputKeys.Brake, default));   // brake to a stop and hold
        Harness.Run(sim, 6, (_, _) => (InputKeys.Up, default));     // and away up the hill
        output.WriteLine(Harness.Describe(sim.Events));
        Assert.Contains(sim.Events, e => e.Code == "hill-stopped");
        Assert.Equal(1, sim.DrillDone);
    }

    [Fact]
    public void Cyclists_ride_in_town_and_drives_run_clean()
    {
        int bikes = 0;
        foreach (int seed in new[] { 1, 2, 3 })
        {
            var sim = new Simulation(Harness.Town(seed)) { Autopilot = true };
            Harness.Run(sim, 240, (s, _) =>
            {
                bikes = Math.Max(bikes, s.Vehicles.Count(v => v.Kind == VehicleKind.Bicycle));
                return (InputKeys.None, default);
            });
            Assert.NotEmpty(sim.FrameBytes());
        }
        output.WriteLine($"most bicycles at once: {bikes}");
        Assert.True(bikes > 0, "no cyclist rode in 12 minutes of town driving");
    }

    [Fact]
    public void Ghost_is_recorded_and_raced()
    {
        var first = new Simulation(DrillConfig("roundabout", 4)) { Autopilot = true };
        Harness.Run(first, 60, (_, _) => (InputKeys.None, default));
        Assert.True(first.GhostTrace.Count > 200);

        var second = new Simulation(DrillConfig("roundabout", 4)) { Autopilot = true, Ghost = first.GhostTrace.ToArray() };
        int plain = new Simulation(DrillConfig("roundabout", 4)).FrameBytes().Length;
        Harness.Run(second, 20, (_, _) => (InputKeys.None, default));
        Assert.NotNull(second.GhostDelta);
        output.WriteLine($"behind the ghost by {second.GhostDelta} s; frame {plain} → {second.FrameBytes().Length} bytes");
    }
}
