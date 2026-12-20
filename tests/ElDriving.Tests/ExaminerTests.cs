using ElDriving.Sim;
using Xunit.Abstractions;

namespace ElDriving.Tests;

/// <summary>
/// Scripted drives: a known mistake must earn exactly the expected remark, and doing it right must earn none.
/// The learner's inputs are given tick by tick, as the page's render loop would send them.
/// </summary>
public class ExaminerTests(ITestOutputHelper output)
{
    private const InputKeys Seat = InputKeys.Cockpit;

    private static Simulation NewDrive(int seed = 11) => new(Harness.Town(seed));

    private static IEnumerable<DriveEvent> Faults(Simulation sim, string code) => sim.Events.Where(e => e.Code == code && e.Severity >= Severity.Minor);

    [Fact]
    public void Moving_off_without_the_belt_is_a_serious_fault()
    {
        var sim = NewDrive();
        Harness.Run(sim, 6, (_, _) => (InputKeys.Up, default));
        var f = Assert.Single(Faults(sim, "seatbelt"));
        Assert.Equal(Severity.Serious, f.Severity);
    }

    [Fact]
    public void Belt_on_before_moving_off_is_praised()
    {
        var sim = NewDrive();
        Harness.Run(sim, 6, (_, t) => (t < 0.1 ? InputKeys.Seatbelt : InputKeys.Up, default));
        Assert.Empty(Faults(sim, "seatbelt"));
        Assert.Contains(sim.Events, e => e.Code == "seatbelt" && e.Severity == Severity.Pass);
    }

    // ------------------------------------------------------------------ mirrors

    /// <summary>Belt on, in the driver's seat, accelerating gently; the script adds glances and signals.</summary>
    private static Simulation MirrorDrive(Func<double, (InputKeys keys, DriveAxes axes)> extra)
    {
        var sim = NewDrive();
        Harness.Run(sim, 9, (s, t) =>
        {
            var (k, a) = extra(t);
            // The interior mirror before moving off (that check is not what these tests are about).
            if (t < 0.4) a = new DriveAxes(0, 0, 0, LookYaw: 0.5, LookPitch: 0.12);
            var keys = Seat | k | (t < 0.1 ? InputKeys.Seatbelt : 0) | (s.Player.U < 5 ? InputKeys.Up : 0);
            return (keys, a);
        });
        return sim;
    }

    [Fact]
    public void Signalling_without_a_mirror_check_is_marked()
    {
        var sim = MirrorDrive(t => (t is > 6.5 and < 6.55 ? InputKeys.SignalRight : 0, default));
        Assert.Contains(sim.Events, e => e.Code == "mirrors" && e.Title.StartsWith("Signalled without checking"));
    }

    [Fact]
    public void Signalling_after_the_right_mirror_is_not_marked()
    {
        // Glance at the right door mirror by looking there (yaw right, pitch down), then signal right.
        var sim = MirrorDrive(t => (
            t is > 6.5 and < 6.55 ? InputKeys.SignalRight : 0,
            t is > 5.5 and < 6.1 ? new DriveAxes(0, 0, 0, LookYaw: 1.1, LookPitch: -0.12) : default));
        Assert.DoesNotContain(sim.Events, e => e.Code == "mirrors" && e.Title.StartsWith("Signalled without checking"));
        Assert.True(sim.Exam.GlancesRight >= 1);
    }

    [Fact]
    public void Head_direction_is_read_as_mirrors_and_head_turns()
    {
        var sim = NewDrive();
        // A look out of the left window counts as looking left, not as the left mirror.
        Harness.Run(sim, 0.5, (_, _) => (Seat, new DriveAxes(0, 0, 0, LookYaw: -1.4, LookPitch: 0)));
        Assert.Equal(0, sim.Exam.GlancesLeft);
        Harness.Run(sim, 0.5, (_, _) => (Seat, new DriveAxes(0, 0, 0, LookYaw: -0.78, LookPitch: -0.18)));
        Assert.Equal(1, sim.Exam.GlancesLeft);
        Harness.Run(sim, 0.5, (_, _) => (Seat, new DriveAxes(0, 0, 0, LookYaw: 0.5, LookPitch: 0.12)));
        Assert.Equal(1, sim.Exam.GlancesInterior);
        // Outside the driver's seat nothing is counted.
        Harness.Run(sim, 0.5, (_, _) => (InputKeys.None, new DriveAxes(0, 0, 0, LookYaw: 0.5, LookPitch: 0.12)));
        Assert.Equal(1, sim.Exam.GlancesInterior);
    }

    [Fact]
    public void Mirrors_are_not_judged_outside_the_drivers_seat()
    {
        var sim = NewDrive();
        Harness.Run(sim, 7, (s, t) => ((t < 0.1 ? InputKeys.Seatbelt : 0) | (t is > 4.0 and < 4.05 ? InputKeys.SignalRight : 0)
            | (s.Player.U < 5 ? InputKeys.Up : 0), default));
        Assert.Empty(Faults(sim, "mirrors"));
        Assert.Equal(0, sim.Exam.MirrorChecksDue);
    }

    // ------------------------------------------------------------------ habits and the verdict

    [Fact]
    public void A_third_minor_fault_of_a_kind_becomes_a_serious_habit()
    {
        var sim = NewDrive();
        // The horn in town with no danger, three times (the examiner lets 30 s pass between two such remarks).
        Harness.Run(sim, 220, (_, t) => ((t % 35) is > 1 and < 1.2 ? InputKeys.Horn : 0, default));
        Assert.True(Faults(sim, "horn-town").Count() >= 3);
        var habit = Assert.Single(sim.Events, e => e.Code == "habit-horn-town");
        Assert.Equal(Severity.Serious, habit.Severity);
        Assert.Equal(Competence.Safety, Simulation.CompetenceFor(habit.Code));
    }

    private static DriveEvent Ev(Severity s, string code) => new(0, s, code, code, "", "basics");

    [Fact]
    public void Two_serious_faults_on_one_line_of_the_grid_fail_the_test()
    {
        var sim = NewDrive();
        sim.Events.Add(Ev(Severity.Serious, "skid"));
        sim.Events.Add(Ev(Severity.Serious, "rollback"));
        var v = sim.Judge();
        Assert.Equal(80, v.Score);
        Assert.False(v.Passed);
        Assert.Equal(Rating.Insufficient, v.Grid.Single(g => g.Competence == Competence.Control).Rating);
    }

    [Fact]
    public void Serious_faults_on_different_lines_can_still_pass()
    {
        var sim = NewDrive();
        sim.Events.Add(Ev(Severity.Serious, "skid"));
        sim.Events.Add(Ev(Severity.Serious, "line"));
        var v = sim.Judge();
        Assert.True(v.Passed, string.Join(" ", v.Reasons));
        Assert.Equal(Rating.NeedsWork, v.Grid.Single(g => g.Competence == Competence.Control).Rating);
    }

    [Fact]
    public void Any_eliminatory_fault_fails_whatever_the_score()
    {
        var sim = NewDrive();
        sim.Events.Add(Ev(Severity.Eliminatory, "red-light"));
        for (int i = 0; i < 5; i++) sim.Events.Add(Ev(Severity.Pass, "observation"));
        var v = sim.Judge();
        Assert.False(v.Passed);
        Assert.Equal(Rating.Dangerous, v.Grid.Single(g => g.Competence == Competence.Priorities).Rating);
    }

    [Fact]
    public void Minor_faults_are_weighed_against_the_distance_driven()
    {
        var sim = NewDrive();
        for (int i = 0; i < 4; i++) sim.Events.Add(Ev(Severity.Minor, "signal"));
        Assert.Equal(88, sim.Judge().Score);   // nothing driven: no allowance
        Assert.Equal(0, sim.Judge().MinorAllowance);
    }

    [Fact]
    public void A_test_is_only_passed_at_the_destination()
    {
        var sim = NewDrive();
        Assert.True(sim.Judge().Passed);
        var v = sim.Verdict;
        Assert.False(v.Passed);
        Assert.Contains(v.Reasons, r => r.Contains("destination"));
    }

    // ------------------------------------------------------------------ reactions

    /// <summary>Drives to about 36 km/h on the autopilot, then puts a pedestrian in the road 30 m ahead and hands over to the script.</summary>
    private Simulation HazardDrive(Func<double, InputKeys> afterHazard)
    {
        // (a seed whose autopilot finds a long clear street early: traffic slowing for speed bumps made seed 37 too slow)
        var sim = new Simulation(Harness.Town(61)) { Autopilot = true };
        Harness.Run(sim, 60, (s, _) => (InputKeys.None, default));
        int tries = 0;
        while (!(sim.Player.U > 8 && sim.Nav.Edge >= 0 && sim.Nav.InNode < 0 && sim.Nav.DistToBox > 45) && tries++ < 3000)
            sim.Tick(Harness.Step, InputKeys.None);
        Assert.True(sim.Player.U > 8, "the autopilot never reached speed on a long enough street");
        sim.Autopilot = false;
        var p = sim.Player;
        var at = p.Pos + p.Heading * 30;
        sim.Pedestrians.Add(new Pedestrian
        {
            Id = 99001, Pos = at - p.Heading.Right * 3, From = at - p.Heading.Right * 3, To = at + p.Heading.Right * 3,
            Heading = p.Heading.Right, State = PedState.Crossing, Gait = 1.3, Pace = 1.3, BasePace = 1.3, Jaywalk = true, Scenario = true
        });
        double t0 = sim.Time;
        Harness.Run(sim, 2.5, (s, t) => (afterHazard(t - t0), default));
        output.WriteLine(Harness.Describe(sim.Events.Where(e => e.Time >= t0)));
        return sim;
    }

    [Fact]
    public void Staying_on_the_accelerator_towards_a_pedestrian_is_a_slow_reaction()
    {
        var sim = HazardDrive(_ => InputKeys.Up | InputKeys.Seatbelt);
        Assert.Contains(sim.Events, e => e.Code == "reaction");
        Assert.True(sim.Exam.Hazards >= 1);
    }

    [Fact]
    public void Lifting_off_at_once_is_a_quick_reaction()
    {
        var sim = HazardDrive(t => t < 0.4 ? InputKeys.Up : InputKeys.Down);
        Assert.DoesNotContain(sim.Events, e => e.Code == "reaction" && e.Severity >= Severity.Minor);
        Assert.True(sim.Exam.Hazards >= 1);
        Assert.InRange(sim.Exam.ReactionWorst, 0, 1.2);
    }

    // ------------------------------------------------------------------ the examiner's tasks

    [Fact]
    public void Emergency_stop_on_command_is_judged()
    {
        foreach (int seed in Enumerable.Range(1, 30))
        {
            // Drive until STOP is called (the autopilot cannot pull up for the other tasks, which are then cancelled).
            var config = Harness.Town(seed);
            config.ExaminerTasks = true;
            var sim = new Simulation(config) { Autopilot = true };
            sim.PlanTasks(20, ExamTask.EmergencyStop);
            bool called = false;
            for (int i = 0; i < 300 / Harness.Step && !sim.Finished; i++)
            {
                sim.Tick(Harness.Step, InputKeys.None);
                if (sim.TaskPrompt == "STOP!") { called = true; break; }
            }
            if (!called) { output.WriteLine($"seed {seed}: given {sim.Exam.TasksGiven}, task {sim.Task}, prompt {sim.TaskPrompt}"); continue; }
            sim.Autopilot = false;
            Harness.Run(sim, 8, (s, _) => (s.Player.U > 0.05 ? InputKeys.Down : InputKeys.Brake, new DriveAxes(0, 0, 1)));
            output.WriteLine($"seed {seed}: reaction {sim.Exam.EmergencyReaction:0.00} s, {sim.Exam.EmergencyDistance:0.0} m");
            output.WriteLine(Harness.Describe(sim.Events.Where(e => e.Code.StartsWith("task") || e.Severity >= Severity.Minor)));
            Assert.Contains(sim.Events, e => e.Code == "task-emergency" && e.Severity == Severity.Pass);
            Assert.DoesNotContain(sim.Events, e => e.Code == "harsh-brake");   // asked for: not marked
            Assert.InRange(sim.Exam.EmergencyReaction, 0, 0.2);
            return;
        }
        Assert.Fail("No drive among 30 seeds called for an emergency stop.");
    }

    [Fact]
    public void Drills_have_no_examiner_tasks()
    {
        var sim = new Simulation(new DriveConfig { Seed = 5, Drill = "following", ExaminerTasks = true });
        Assert.False(sim.TasksOn);
    }

    // ------------------------------------------------------------------ the replay

    [Fact]
    public void The_drive_is_recorded_for_the_replay()
    {
        var sim = Harness.Autopilot(Harness.Town(13), 30);
        Assert.InRange(sim.ReplayFrames, 140, 151);
        var bytes = sim.ReplayBytes();
        var f = System.Runtime.InteropServices.MemoryMarshal.Cast<byte, float>(bytes);
        Assert.Equal(-Simulation.ReplayVersion, f[0]);
        Assert.Equal(sim.ReplayFrames, (int)f[1]);
        int edges = (int)f[2], nodes = (int)f[3], buildings = (int)f[4];
        Assert.True(edges > 0 && nodes > 1);
        Assert.True(buildings > 0, "a drive in town keeps the houses along its streets");
        // Each road says how it is built: a town street here, with its pavement.
        Assert.Equal((float)Zone.City, f[Simulation.ReplayHeader + 6]);
        Assert.True(f[Simulation.ReplayHeader + 9] > 0);
        // Walk the frames: each is 10 numbers, 6 per vehicle and 3 per pedestrian.
        int at = Simulation.ReplayHeader + edges * Simulation.ReplayEdgeSize + nodes * Simulation.ReplayNodeSize + buildings * Simulation.ReplayBuildingSize, frames = 0;
        double last = -1;
        while (at < f.Length)
        {
            Assert.True(f[at] > last);
            last = f[at];
            at += 10 + 6 * (int)f[at + 8] + 3 * (int)f[at + 9];
            frames++;
        }
        Assert.Equal(f.Length, at);
        Assert.Equal(sim.ReplayFrames, frames);
    }
}
