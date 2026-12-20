using ElDriving.Sim;
using Xunit;
using Xunit.Abstractions;

namespace ElDriving.Tests;

/// <summary>Speed bumps, speed cameras, toll plazas and carts (City.Roadside.cs, Simulation.Roadside.cs).</summary>
public class RoadsideTests(ITestOutputHelper output)
{
    /// <summary>Puts the learner's car on edge e, <paramref name="s"/> m from A going towards B (or from B towards A), <paramref name="lat"/> m right of the centreline.</summary>
    private static void Place(Simulation sim, Edge e, double s, double lat, double speed, bool fromA = true)
    {
        var a = sim.City.Nodes[e.A].Pos;
        var dir = fromA ? e.Dir : -e.Dir;
        sim.City.UpdateStreaming(a + e.Dir * s);
        sim.Player.Pos = a + e.Dir * s + dir.Right * lat;
        sim.Player.Angle = dir.Angle;
        sim.Player.Speed = speed;
        sim.Player.Belt = true;
    }

    private static Edge TollEdge(Simulation sim) => TollAt(sim).e;

    /// <summary>The plaza on the grand tour's motorway (row 12), and its column.</summary>
    private static (Edge e, int i) TollAt(Simulation sim)
    {
        for (int i = 16; i < 40; i++)
        {
            sim.City.GetRegion(i / City.RS, 12 / City.RS);
            if (sim.City.EdgeExists(i, 12, 0) && sim.City.Edges[City.EdgeIdOf(i, 12, 0)] is { Toll: true } e) return (e, i);
        }
        throw new Xunit.Sdk.XunitException("no toll plaza on the grand tour's motorway");
    }

    [Fact]
    public void The_replay_keeps_the_toll_plaza_driven_through_and_its_motorway()
    {
        var sim = new Simulation(Harness.Town(5));
        var e = TollEdge(sim);
        Place(sim, e, e.TollS - 40, e.DriveOff, 10);
        Harness.Run(sim, 6, (_, _) => (InputKeys.None, default));
        var f = System.Runtime.InteropServices.MemoryMarshal.Cast<byte, float>(sim.ReplayBytes());
        int edges = (int)f[2];
        bool found = false;
        for (int k = 0; k < edges; k++)
        {
            int at = Simulation.ReplayHeader + k * Simulation.ReplayEdgeSize;
            if (f[at + 16] < 0) continue;
            found = true;
            Assert.Equal((float)Zone.Motorway, f[at + 6]);
            Assert.Equal((float)e.TollS, f[at + 16], 2);
            Assert.Equal(e.Lanes, (int)f[at + 7]);
        }
        Assert.True(found, "no road with a toll plaza in the recording");
        int nodes = (int)f[3];
        int bAt = Simulation.ReplayHeader + edges * Simulation.ReplayEdgeSize + nodes * Simulation.ReplayNodeSize;
        for (int k = 0; k < (int)f[4]; k++)
        {
            // No building stands on the plaza.
            int b = bAt + k * Simulation.ReplayBuildingSize;
            var centre = new Vec2(f[b] + f[b + 2] / 2, f[b + 1] + f[b + 3] / 2);
            Assert.True(Vec2.Dist(centre, sim.City.Nodes[e.A].Pos + e.Dir * e.TollS) > City.TollHalf);
        }
    }

    [Fact]
    public void Towns_have_speed_bumps_and_each_is_clear_of_junctions_and_zebras()
    {
        var sim = new Simulation(Harness.Town(5));
        var bumps = sim.City.LoadedEdges.Where(e => e.HasBump).ToList();
        Assert.NotEmpty(bumps);
        foreach (var e in bumps)
        {
            Assert.InRange(e.BumpS, sim.City.Nodes[e.A].Box + 5, e.Length - sim.City.Nodes[e.B].Box - 5);
            if (e.HasCrosswalk) Assert.True(Math.Abs(e.BumpS - e.CrosswalkS) >= 6);
        }
    }

    [Fact]
    public void Crossing_a_bump_fast_is_a_fault_and_jolts_the_car()
    {
        var sim = new Simulation(Harness.Town(5));
        Harness.Run(sim, 1, (_, _) => (InputKeys.None, default));
        var e = sim.City.LoadedEdges.First(x => x.HasBump && x.Zone == Zone.City && x.BumpS > 25 && x.OneWay >= 0);
        Place(sim, e, e.BumpS - 20, e.DriveOff, 12);
        double pitch = 0;
        Harness.Run(sim, 2.5, (s, _) => { pitch = Math.Max(pitch, Math.Abs(s.BodyPitch)); return (InputKeys.Up, default); });
        output.WriteLine(Harness.Describe(sim.Events));
        Assert.Contains(sim.Events, x => x.Code == "bump-speed" && x.Severity >= Severity.Minor);
        Assert.True(pitch > 0.01, $"the body hardly moved: {pitch:0.000} rad");
    }

    [Fact]
    public void A_toll_plaza_widens_the_grand_tour_motorway_between_the_cities()
    {
        var sim = new Simulation(Harness.Town(5));
        var (e, ti) = TollAt(sim);
        Assert.True(e.Toll);
        Assert.Equal(40, e.SpeedLimit);
        Assert.Equal(City.TollHalf, e.HalfAt(e.TollS));
        Assert.Equal(e.Half, e.HalfAt(e.TollS - City.TollTaper - 1));
        // The booths stand on islands between the lanes; the lanes themselves are open road.
        var a = sim.City.Nodes[e.A].Pos;
        var island = a + e.Dir * e.TollS + e.Dir.Right * (City.TollLaneLat(1) - City.TollLaneWidth / 2 - City.TollIslandWidth / 2);
        var loc = sim.City.Locate(island);
        Assert.Equal(Surface.Building, loc.Surface);
        Assert.True(loc.Toll);
        Assert.Equal(Surface.Road, sim.City.Locate(a + e.Dir * e.TollS + e.Dir.Right * City.TollLaneLat(1)).Surface);
        // The limit steps down to it.
        Assert.Equal(60, sim.City.Edges[City.EdgeIdOf(ti - 1, 12, 0)].SpeedLimit);
    }

    [Fact]
    public void Stopping_at_the_booth_pays_and_raises_the_barrier()
    {
        var sim = new Simulation(Harness.Town(5));
        var e = TollEdge(sim);
        Place(sim, e, e.TollS + City.TollBarrier - sim.Player.Length / 2 - 2, City.TollLaneLat(1), 0);
        Harness.Run(sim, 4, (_, _) => (InputKeys.None, default));
        Assert.Contains(sim.Events, x => x.Code == "toll-paid" && x.Severity == Severity.Pass);
        // Through the raised barrier without hitting it.
        Harness.Run(sim, 4, (_, _) => (InputKeys.Up, default));
        output.WriteLine(Harness.Describe(sim.Events));
        Assert.DoesNotContain(sim.Events, x => x.Code == "toll-barrier");
        Assert.True(Vec2.Dot(sim.Player.Pos - (sim.City.Nodes[e.A].Pos + e.Dir * e.TollS), e.Dir) > City.TollBarrier + 3, "the car did not get past the barrier");
    }

    [Fact]
    public void Driving_through_a_closed_barrier_breaks_it_and_is_a_serious_fault()
    {
        var sim = new Simulation(Harness.Town(5));
        var e = TollEdge(sim);
        Place(sim, e, e.TollS - 12, City.TollLaneLat(2), 9);
        Harness.Run(sim, 2.5, (_, _) => (InputKeys.Up, default));
        output.WriteLine(Harness.Describe(sim.Events));
        Assert.Contains(sim.Events, x => x.Code == "toll-barrier" && x.Severity == Severity.Serious);
        Assert.Contains(sim.Events, x => x.Code == "toll-speed");
    }

    [Fact]
    public void A_speed_camera_flashes_a_car_over_the_limit()
    {
        Simulation? sim = null; Edge? cam = null;
        for (int seed = 1; seed < 40 && cam == null; seed++)
        {
            sim = new Simulation(Harness.Town(seed));
            cam = sim.City.LoadedEdges.FirstOrDefault(x => x.HasCamera && x.Structure == Structure.None && x.Zone != Zone.Motorway);
        }
        Assert.NotNull(cam);
        bool fromA = cam!.CameraFrom == cam.A;
        double s = fromA ? cam.CameraS - 25 : cam.CameraS + 25;
        Place(sim!, cam, s, cam.DriveOff, MathUtil.Ms(cam.SpeedLimit + 25), fromA);
        Harness.Run(sim!, 2.5, (_, _) => (InputKeys.Up, default));
        output.WriteLine(Harness.Describe(sim!.Events));
        Assert.Contains(sim.Events, x => x.Code == "speed-camera");
    }

    [Fact]
    public void Hooting_at_a_cart_is_a_fault()
    {
        var sim = new Simulation(Harness.Town(5));
        Harness.Run(sim, 2, (_, _) => (InputKeys.None, default));
        var path = ElDriving.Sim.Path.Build(sim.City, new List<int> { sim.Nav.From, sim.Nav.Toward });
        var cart = new Vehicle { Id = 99003, Kind = VehicleKind.Cart, Path = path, S = sim.Nav.S + 14, Length = 3.8, Width = 1.5, Cruise = 0, IsScenario = true, Stationed = true };
        cart.Place();
        sim.Vehicles.Add(cart);
        sim.Tick(Harness.Step, InputKeys.Horn);
        sim.Tick(Harness.Step, InputKeys.None);
        Assert.Contains(sim.Events, x => x.Code == "horn-cart");
    }
}
