using System.Buffers.Binary;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using ElDriving.Sim;

namespace ElDriving.Services;

/// <summary>One examiner remark of a shared drive. Title and detail are the English source texts, so the person who opens
/// the file reads them in their own language.</summary>
public sealed record SharedEvent(double T, string Sev, string Code, string Title, string Detail, string Lesson);

/// <summary>
/// A drive or a drill attempt saved to a file to show somebody else (an instructor, a friend): what the debrief says, the
/// top-down replay, and for a drill the ghost to race on the same course.
/// </summary>
public sealed record SharedDrive
{
    public int Version { get; init; } = DriveShare.Version;
    public DateTime Date { get; init; }
    /// <summary>The drill's id, or null for a live drive.</summary>
    public string? Drill { get; init; }
    public int Seed { get; init; }
    public string Vehicle { get; init; } = "";
    public int Score { get; init; }
    public bool Passed { get; init; }
    public bool Finished { get; init; }
    public int Stars { get; init; } = -1;
    public double Seconds { get; init; }
    public double Distance { get; init; }
    public List<SharedEvent> Events { get; init; } = new();
    /// <summary>The drill attempt as a ghost (flat t, x, y, angle), when it reached the end of the drill.</summary>
    public double[]? Ghost { get; init; }

    /// <summary>The recording Simulation.ReplayBytes() made; not part of the JSON header.</summary>
    [System.Text.Json.Serialization.JsonIgnore] public byte[] Replay { get; init; } = Array.Empty<byte>();

    public bool IsDrill => Drill is not null;
}

/// <summary>
/// The .eldrive file: gzip of "ELDRIVE" and a version byte, the length of the header (int32, little-endian), the header as
/// UTF-8 JSON, then the replay recording as it is.
/// </summary>
public static class DriveShare
{
    public const int Version = 1;
    public const string Extension = ".eldrive";
    public const string MimeType = "application/x-eldrive";
    /// <summary>A file bigger than this is refused before it is read: a 30-minute drive is a few megabytes.</summary>
    public const long MaxFileBytes = 32L << 20;
    private const int MaxUnpacked = 96 << 20, MaxHeader = 4 << 20;
    private static readonly byte[] Magic = "ELDRIVE"u8.ToArray();
    private static readonly JsonSerializerOptions Json = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };

    public static byte[] Write(SharedDrive drive)
    {
        var header = JsonSerializer.SerializeToUtf8Bytes(drive, Json);
        using var output = new MemoryStream();
        using (var gz = new GZipStream(output, CompressionLevel.Optimal, leaveOpen: true))
        {
            gz.Write(Magic);
            gz.WriteByte(Version);
            Span<byte> len = stackalloc byte[4];
            BinaryPrimitives.WriteInt32LittleEndian(len, header.Length);
            gz.Write(len);
            gz.Write(header);
            gz.Write(drive.Replay);
        }
        return output.ToArray();
    }

    /// <summary>Reads a file made by <see cref="Write"/>. Throws <see cref="FormatException"/> for anything else.</summary>
    public static SharedDrive Read(byte[] file)
    {
        byte[] raw;
        try
        {
            using var gz = new GZipStream(new MemoryStream(file), CompressionMode.Decompress);
            using var unpacked = new MemoryStream();
            var buffer = new byte[81920];
            int n;
            while ((n = gz.Read(buffer, 0, buffer.Length)) > 0)
            {
                if (unpacked.Length + n > MaxUnpacked) throw new FormatException("The file is too big.");
                unpacked.Write(buffer, 0, n);
            }
            raw = unpacked.ToArray();
        }
        catch (InvalidDataException) { throw new FormatException("Not an ElDriving drive file."); }

        if (raw.Length < Magic.Length + 5 || !raw.AsSpan(0, Magic.Length).SequenceEqual(Magic))
            throw new FormatException("Not an ElDriving drive file.");
        if (raw[Magic.Length] > Version) throw new FormatException("This drive was saved by a newer version of ElDriving.");
        int at = Magic.Length + 1;
        int headerLength = BinaryPrimitives.ReadInt32LittleEndian(raw.AsSpan(at, 4));
        at += 4;
        if (headerLength <= 0 || headerLength > MaxHeader || headerLength > raw.Length - at) throw new FormatException("The drive file is damaged.");

        SharedDrive? drive;
        try { drive = JsonSerializer.Deserialize<SharedDrive>(raw.AsSpan(at, headerLength), Json); }
        catch (JsonException) { throw new FormatException("The drive file is damaged."); }
        if (drive is null) throw new FormatException("The drive file is damaged.");

        var replay = raw.AsSpan(at + headerLength).ToArray();
        if (!ReplayValid(replay)) throw new FormatException("The drive file is damaged.");
        var ghost = drive.Ghost is { Length: >= 8 } g && g.Length % 4 == 0 && g.All(double.IsFinite) ? g : null;
        return drive with { Replay = replay, Ghost = ghost, Events = drive.Events ?? new() };
    }

    /// <summary>
    /// True when the recording has the shape Simulation.ReplayBytes() gives it (header, roads, junctions, buildings, then
    /// frames that end exactly at the end), so the replay never reads past it or loops on a made-up count. Recordings of
    /// version 1 (no version number, no buildings, short road rows) are still read.
    /// </summary>
    public static bool ReplayValid(byte[] bytes)
    {
        if (bytes.Length < 12 || bytes.Length % 4 != 0) return false;
        var f = MemoryMarshal.Cast<byte, float>(bytes.AsSpan());
        long at;
        int expected;
        if (f[0] == -Simulation.ReplayVersion)
        {
            if (f.Length < Simulation.ReplayHeader || !IsCount(f[1]) || !IsCount(f[2]) || !IsCount(f[3]) || !IsCount(f[4])) return false;
            expected = (int)f[1];
            at = Simulation.ReplayHeader + (long)f[2] * Simulation.ReplayEdgeSize + (long)f[3] * Simulation.ReplayNodeSize + (long)f[4] * Simulation.ReplayBuildingSize;
        }
        else
        {
            if (!IsCount(f[0]) || !IsCount(f[1]) || !IsCount(f[2])) return false;
            expected = (int)f[0];
            at = 3 + (long)f[1] * 6 + (long)f[2] * 4;
        }
        int frames = 0;
        while (at < f.Length)
        {
            if (at + 10 > f.Length || !IsCount(f[(int)at + 8]) || !IsCount(f[(int)at + 9])) return false;
            at += 10 + 6L * (int)f[(int)at + 8] + 3L * (int)f[(int)at + 9];
            frames++;
        }
        return at == f.Length && frames == expected;

        static bool IsCount(float v) => v >= 0 && v < 1_000_000 && v == MathF.Floor(v);
    }

    /// <summary>A file name for the drive: the app, what it was, and when.</summary>
    public static string FileName(SharedDrive d) =>
        $"eldriving-{(d.Drill is { } id ? "drill-" + id : "drive")}-{d.Date:yyyy-MM-dd-HHmm}{Extension}";
}
