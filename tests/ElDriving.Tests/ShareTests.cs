using System.IO.Compression;
using ElDriving.Services;
using ElDriving.Sim;

namespace ElDriving.Tests;

/// <summary>The .eldrive file a learner sends to an instructor: it must come back as it went, and refuse anything else.</summary>
public class ShareTests
{
    private static SharedDrive Recorded(out Simulation sim, string? drill = null)
    {
        var config = drill is null ? Harness.Town(13) : new DriveConfig { Seed = 7, Drill = drill, Traffic = 1, LiveFeedback = true };
        sim = Harness.Autopilot(config, 30);
        return new SharedDrive
        {
            Date = new DateTime(2026, 12, 18, 10, 30, 0), Drill = drill, Seed = sim.Config.Seed, Vehicle = sim.Player.Model.ToString(),
            Score = sim.Score, Finished = sim.Finished, Seconds = sim.Time, Distance = sim.DistanceDriven,
            Events = sim.Events.Select(e => new SharedEvent(e.Time, e.Severity.ToString().ToLowerInvariant(), e.Code, e.Title, e.Detail, e.LessonId)).ToList(),
            Ghost = sim.GhostTrace.SelectMany(g => new[] { g.T, g.X, g.Y, g.A }).ToArray(),
            Replay = sim.ReplayBytes()
        };
    }

    [Fact]
    public void A_drive_file_reads_back_as_it_was_written()
    {
        var sent = Recorded(out var sim);
        var file = DriveShare.Write(sent);
        var got = DriveShare.Read(file);

        Assert.Equal(sent.Seed, got.Seed);
        Assert.Equal(sent.Date, got.Date);
        Assert.Equal(sent.Score, got.Score);
        Assert.Equal(sent.Events, got.Events);
        Assert.Equal(sent.Replay, got.Replay);
        Assert.True(DriveShare.ReplayValid(got.Replay));
        Assert.True(file.Length < sent.Replay.Length, "the file is compressed");
        Assert.EndsWith(".eldrive", DriveShare.FileName(got));
    }

    [Fact]
    public void A_drill_records_a_replay_and_its_ghost_travels_with_it()
    {
        var sent = Recorded(out var sim, "following");
        Assert.True(sim.ReplayFrames > 50, $"only {sim.ReplayFrames} replay frames in a drill");
        var got = DriveShare.Read(DriveShare.Write(sent));
        Assert.True(got.IsDrill);
        Assert.Equal("following", got.Drill);
        Assert.NotNull(got.Ghost);
        Assert.Equal(sent.Ghost, got.Ghost);
    }

    [Fact]
    public void Other_files_are_refused()
    {
        Assert.Throws<FormatException>(() => DriveShare.Read("not a drive"u8.ToArray()));
        Assert.Throws<FormatException>(() => DriveShare.Read(Gzip("{\"seed\":1}"u8.ToArray())));
        Assert.Throws<FormatException>(() => DriveShare.Read(Array.Empty<byte>()));
    }

    [Fact]
    public void A_damaged_replay_is_refused()
    {
        var sent = Recorded(out _);
        // Cut off in the middle of a frame.
        var cut = sent with { Replay = sent.Replay[..(sent.Replay.Length - 8)] };
        Assert.Throws<FormatException>(() => DriveShare.Read(DriveShare.Write(cut)));
        // A road count that points far past the end.
        var bad = (byte[])sent.Replay.Clone();
        BitConverter.GetBytes(900_000f).CopyTo(bad, 4);
        Assert.False(DriveShare.ReplayValid(bad));
        Assert.Throws<FormatException>(() => DriveShare.Read(DriveShare.Write(sent with { Replay = bad })));
    }

    [Fact]
    public void A_recording_from_before_the_road_details_is_still_read()
    {
        // Version 1: frame count, road count, junction count, roads of six numbers, junctions of four, then the frames.
        float[] old = [2, 1, 2, 0, 0, 72, 0, 3.5f, 0, 0, 0, 3.5f, 0, 72, 0, 3.5f, 0,
            0, 1, 1, 0, 30, 50, 0, 0, 0, 0,
            0.2f, 2, 1, 0, 30, 50, 0, 0, 0, 0];
        var bytes = System.Runtime.InteropServices.MemoryMarshal.AsBytes(old.AsSpan()).ToArray();
        Assert.True(DriveShare.ReplayValid(bytes));
        Assert.False(DriveShare.ReplayValid(bytes[..^4]));
    }

    private static byte[] Gzip(byte[] data)
    {
        using var output = new MemoryStream();
        using (var gz = new GZipStream(output, CompressionMode.Compress)) gz.Write(data);
        return output.ToArray();
    }
}
