using System.Text.Json;
using ElDriving.Sim;
using Microsoft.JSInterop;

namespace ElDriving.Services;

/// <summary>The learner's best attempt at a drill, kept to race against: the course's seed and the trace driven on it.</summary>
public sealed record GhostRun(int Seed, int Stars, double Seconds, string Vehicle, double[] Trace)
{
    /// <summary>The trace as samples (it is stored flat: t, x, y, angle, t, x, ...).</summary>
    public GhostSample[] Samples()
    {
        var s = new GhostSample[Trace.Length / 4];
        for (int i = 0; i < s.Length; i++) s[i] = new GhostSample(Trace[4 * i], Trace[4 * i + 1], Trace[4 * i + 2], Trace[4 * i + 3]);
        return s;
    }

    /// <summary>A trace as stored: t, x, y, angle, t, x, ...</summary>
    public static double[] Flatten(IReadOnlyList<GhostSample> trace)
    {
        var flat = new double[trace.Count * 4];
        for (int i = 0; i < trace.Count; i++) (flat[4 * i], flat[4 * i + 1], flat[4 * i + 2], flat[4 * i + 3]) = (trace[i].T, trace[i].X, trace[i].Y, trace[i].A);
        return flat;
    }
}

/// <summary>Ghost runs in the browser's localStorage, one key per drill (kept apart from the progress record).</summary>
public sealed class GhostStore(IJSRuntime js)
{
    private const string Prefix = "eldriving.ghost.v1.";
    private readonly Dictionary<string, GhostRun?> _cache = new();
    private (string Drill, GhostRun Run)? _shared;

    /// <summary>Hands a ghost from a shared drive file to the drill page, which takes it once (it is not stored).</summary>
    public void OfferShared(string drillId, GhostRun run) => _shared = (drillId, run);

    /// <summary>The shared ghost waiting for this drill, if any; taking it clears it.</summary>
    public GhostRun? TakeShared(string drillId)
    {
        if (_shared is not { } s || s.Drill != drillId) return null;
        _shared = null;
        return s.Run;
    }

    public async Task<GhostRun?> GetAsync(string drillId)
    {
        if (_cache.TryGetValue(drillId, out var run)) return run;
        try
        {
            var json = await js.InvokeAsync<string?>("localStorage.getItem", Prefix + drillId);
            run = string.IsNullOrEmpty(json) ? null : JsonSerializer.Deserialize<GhostRun>(json);
            if (run is { Trace.Length: < 8 }) run = null;
        }
        catch (Exception e) when (e is JsonException or JSException or InvalidOperationException) { run = null; }
        _cache[drillId] = run;
        return run;
    }

    /// <summary>Keeps this attempt if it beats the stored one: more stars, or as many in less time. True when it was kept.</summary>
    public async Task<bool> OfferAsync(string drillId, int seed, int stars, double seconds, string vehicle, IReadOnlyList<GhostSample> trace)
    {
        if (trace.Count < 2 || stars <= 0) return false;
        var best = await GetAsync(drillId);
        if (best != null && (stars < best.Stars || stars == best.Stars && seconds >= best.Seconds)) return false;
        var run = new GhostRun(seed, stars, Math.Round(seconds, 1), vehicle, GhostRun.Flatten(trace));
        try { await js.InvokeVoidAsync("localStorage.setItem", Prefix + drillId, JsonSerializer.Serialize(run)); }
        catch (JSException) { return false; }   // storage full: keep the old one
        _cache[drillId] = run;
        return true;
    }
}
