using ElDriving.Sim;

namespace ElDriving.Tests;

/// <summary>A steering wheel set's own controls: a real clutch pedal and an H-pattern shifter (DriveAxes.Clutch, DriveAxes.Gear).</summary>
public class WheelInputTests
{
    private static Simulation ClutchCar()
    {
        var config = Harness.Town(7, traffic: 0);
        config.Transmission = Transmission.Clutch;
        return new Simulation(config);
    }

    private static DriveAxes Shifter(int gear, double clutch) => new(0, 0, 0, Clutch: clutch, Gear: gear);

    [Fact]
    public void The_clutch_pedal_is_where_the_foot_puts_it()
    {
        var sim = ClutchCar();
        sim.Tick(Harness.Step, InputKeys.None, new DriveAxes(0, 0, 0, Clutch: 0.37));
        Assert.Equal(0.37, sim.Player.ClutchPedal, 3);
        sim.Tick(Harness.Step, InputKeys.None, new DriveAxes(0, 0, 0, Clutch: 1));
        Assert.Equal(1, sim.Player.ClutchPedal, 3);
    }

    [Fact]
    public void The_shifter_selects_a_gear_only_with_the_clutch_down()
    {
        var sim = ClutchCar();
        Assert.Equal(0, sim.Player.Gear);

        // Into first with the clutch up: refused, and it grinds.
        sim.Tick(Harness.Step, InputKeys.None, Shifter(1, 0));
        Assert.Equal(0, sim.Player.Gear);
        Assert.True(sim.Time - sim.Player.GrindAt < 0.1);

        // Clutch down: straight into the gate the lever is in, skipping none.
        sim.Tick(Harness.Step, InputKeys.None, Shifter(2, 1));
        Assert.Equal(2, sim.Player.Gear);

        // Back to neutral needs no clutch.
        sim.Tick(Harness.Step, InputKeys.None, Shifter(0, 0));
        Assert.Equal(0, sim.Player.Gear);

        sim.Tick(Harness.Step, InputKeys.None, Shifter(-1, 1));
        Assert.Equal(-1, sim.Player.Gear);
    }

    [Fact]
    public void Without_a_shifter_the_change_keys_still_step_the_gears()
    {
        var sim = ClutchCar();
        sim.Tick(Harness.Step, InputKeys.Clutch, default);
        for (int i = 0; i < 10; i++) sim.Tick(Harness.Step, InputKeys.Clutch, default);   // the key ramps the pedal down
        sim.Tick(Harness.Step, InputKeys.Clutch | InputKeys.ShiftUp, default);
        Assert.Equal(1, sim.Player.Gear);
    }
}
