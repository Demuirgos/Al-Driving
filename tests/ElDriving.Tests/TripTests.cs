using ElDriving.Sim;
using Xunit.Abstractions;

namespace ElDriving.Tests;

public class TripTests(ITestOutputHelper output)
{
    [Fact]
    public void The_trip_meets_every_situation_once()
    {
        var ids = Trip.Legs.SelectMany(l => l.Situations).ToList();
        Assert.Equal(ids.Count, ids.Distinct().Count());
        Assert.Equal(Situations.All.Select(s => s.Id).Order(), ids.Order());
    }

    [Fact]
    public void A_wrong_answer_is_played_out_then_rewound_to_the_question()
    {
        var trip = new TripJourney(7);
        Assert.True(trip.Begin());
        RunTo(trip, GuidedPhase.Decision, 90);
        trip.Answer(1);
        RunTo(trip, GuidedPhase.Verdict, 60);
        Assert.False(trip.Scene.Outcome!.Correct);
        Assert.Equal([1], trip.Wrong);

        trip.Rewind();
        Assert.Equal(GuidedPhase.Decision, trip.Scene.GuidedPhase);
        trip.Answer(1);   // already tried: refused
        Assert.Equal(GuidedPhase.Decision, trip.Scene.GuidedPhase);
        trip.Answer(0);
        RunTo(trip, GuidedPhase.Verdict, 60);
        Assert.True(trip.Scene.Outcome!.Correct);
        trip.Next();
        Assert.Equal(1, trip.Results[0].Tries);
    }

    [Fact]
    public void The_car_cruises_to_the_next_situations()
    {
        var trip = new TripJourney(11);
        bool jumped = false;
        trip.JumpedAhead += () => jumped = true;
        Assert.True(trip.Begin());
        for (int k = 0; k < 3; k++)
        {
            RunTo(trip, GuidedPhase.Decision, 90);
            trip.Answer(0);
            RunTo(trip, GuidedPhase.Verdict, 60);
            Assert.True(trip.Scene.Outcome!.Correct, trip.Stop.Situation.Id);
            trip.Next();
            Assert.NotNull(trip.Cruise);
            var start = trip.Cruise!.Player.Pos;
            while (trip.Cruise != null) trip.Tick(Harness.Step);
            output.WriteLine($"{trip.Stop.Situation.Id}: {trip.CruiseTime:0} s, {Vec2.Dist(start, trip.Scene.Player.Pos):0} m as the crow flies{(jumped ? ", jumped" : "")}");
            // It gets there, or after about two minutes the trip jumps ahead to it; either way the car has been somewhere.
            Assert.True(trip.CruiseTime <= TripJourney.CruiseCap + 0.1);
            Assert.True(jumped || trip.CruiseTime > 20, $"the cruise to {trip.Stop.Situation.Id} was over at once");
            Assert.True(Vec2.Dist(start, trip.Scene.Player.Pos) > 100 || !jumped);
            jumped = false;
        }
    }

    public static TheoryData<string> Ids() => new(Situations.All.Select(s => s.Id));

    [Theory]
    [MemberData(nameof(Ids))]
    public void Every_situation_is_staged_and_its_right_answer_judged_right(string id)
    {
        var sim = new Simulation(new DriveConfig { Seed = 5, Situation = id, Trip = true });
        sim.SkipToDecision();
        Assert.Equal(GuidedPhase.Decision, sim.GuidedPhase);
        sim.AnswerSituation(0);
        for (double t = 0; t < 90 && sim.GuidedPhase != GuidedPhase.Verdict; t += Harness.Step) sim.Tick(Harness.Step, InputKeys.None);
        Assert.Equal(GuidedPhase.Verdict, sim.GuidedPhase);
        Assert.True(sim.Outcome!.Correct, Harness.Describe(sim.Outcome.Faults));
    }

    /// <summary>The whole trip, right answers only (slow: run it by name to see how the cruises go).</summary>
    [Fact(Skip = "Diagnostic: a few minutes")]
    public void The_whole_trip()
    {
        var trip = new TripJourney(5);
        string? jump = null;
        trip.JumpedAhead += () => jump = " JUMPED";
        Assert.True(trip.Begin());
        while (!trip.Done)
        {
            RunTo(trip, GuidedPhase.Decision, 120);
            trip.Answer(0);
            RunTo(trip, GuidedPhase.Verdict, 90);
            var s = trip.Scene;
            output.WriteLine($"{trip.Index,2} {trip.Stop.Situation.Id,-16} {s.PlaceName,-28} correct={s.Outcome?.Correct}");
            trip.Next();
            if (trip.Done) break;
            jump = null;
            while (trip.Cruise != null) trip.Tick(Harness.Step);
            output.WriteLine($"     cruise {trip.CruiseTime,4:0} s{jump}");
        }
        output.WriteLine($"skipped: {string.Join(", ", trip.Skipped.Select(s => s.Id))}");
    }

    private static void RunTo(TripJourney trip, GuidedPhase phase, double seconds)
    {
        double end = trip.Active.Time + seconds;
        while (trip.Cruise != null || trip.Scene.GuidedPhase != phase && trip.Scene.Time < end) trip.Tick(Harness.Step);
        Assert.Equal(phase, trip.Scene.GuidedPhase);
    }
}
