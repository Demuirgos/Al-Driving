namespace ElDriving.Sim;

/// <summary>How the examiner rates one line of the competence grid, from best to worst.</summary>
public enum Rating { NotAssessed, NoRemarks, Good, Acceptable, NeedsWork, Insufficient, Dangerous }

/// <summary>One line of the grid: its rating, the good decisions and the faults behind it.</summary>
public sealed record CompetenceResult(Competence Competence, Rating Rating, int Passes, IReadOnlyList<DriveEvent> Faults);

/// <summary>The examiner's decision and how it was reached.</summary>
/// <param name="MinorAllowance">Minor faults that cost nothing, for the distance driven.</param>
/// <param name="Reasons">Why the test was not passed (empty when it was).</param>
public sealed record Verdict(int Score, bool Passed, int MinorAllowance, IReadOnlyList<CompetenceResult> Grid, IReadOnlyList<string> Reasons);

/// <summary>
/// The scoring. A score out of 100 (an eliminatory fault costs 25, a serious one 10, a minor one 3 once the allowance
/// for the distance driven is used up, and a good decision gives one back, up to 5), a rating for every line of the
/// competence grid, and the decision: passed with no eliminatory fault, no line rated insufficient (two serious faults
/// on it) and a score of at least 70. The same minor fault made three times is a habit, which the examiner marks
/// as one serious fault. And while the examiner has asked for a manoeuvre, the faults it cannot avoid are not marked.
/// </summary>
public sealed partial class Simulation
{
    /// <summary>One minor fault costs nothing for every this many metres driven, up to <see cref="MaxMinorAllowance"/>.</summary>
    public const double MetresPerFreeMinor = 1500;
    public const int MaxMinorAllowance = 6, PassMark = 70, HabitCount = 3;

    private readonly HashSet<string> _habits = new();

    /// <summary>A fault the examiner's own task makes unavoidable (crossing to the other side to turn round, braking hard when told to).</summary>
    private bool ExemptNow(string code) => _taskExempt is { } ex && ex.Contains(code) || RoadsideExempt(code);

    /// <summary>After a minor fault: the third of a kind becomes a habit, marked as serious.</summary>
    private void NoteHabit(string code, string title, string lesson)
    {
        if (_habits.Contains(code)) return;
        int n = 0;
        foreach (var e in Events) if (e.Code == code && e.Severity == Severity.Minor) n++;
        if (n < HabitCount) return;
        _habits.Add(code);
        string what = title.Split('(')[0].Trim();
        AddEvent(new DriveEvent(Time, Severity.Serious, "habit-" + code, $"Repeated fault: {what}",
            $"The same mistake {n} times is a habit, not a slip: the examiner marks a repeated fault as a serious one.", lesson));
    }

    /// <summary>The competence a remark belongs to, including the habits and the remarks added with the examiner's tasks.</summary>
    public static Competence CompetenceFor(string code)
    {
        if (code.StartsWith("habit-", StringComparison.Ordinal)) return CompetenceFor(code[6..]);
        return code switch
        {
            "mirrors" or "reaction" => Competence.Observation,
            "night-speed" or "crest-speed" => Competence.Speed,
            "late-lane" => Competence.Position,
            "hill-start" or "emergency-stop" => Competence.Control,
            _ when code.StartsWith("task", StringComparison.Ordinal) => Competence.Manoeuvres,
            _ => CompetenceOf(code)
        };
    }

    /// <summary>The decree's articles behind a remark, including the habits and the remarks of this file's family.</summary>
    public static string? ArticleFor(string code)
    {
        if (code.StartsWith("habit-", StringComparison.Ordinal)) return ArticleFor(code[6..]);
        return code switch
        {
            "mirrors" => ArticleOf("blind-spot"),
            "late-lane" => ArticleOf("lane-signal"),
            "night-speed" or "crest-speed" => "Art. 11, 12",
            "reaction" => ArticleOf("harsh-brake"),
            _ when code.StartsWith("task", StringComparison.Ordinal) => null,
            _ => ArticleOf(code)
        };
    }

    private static bool Counts(DriveEvent e) => e.Code is not ("arrived" or "stage") && e.Severity != Severity.Info;

    public int Score => Judge().Score;
    public bool PassedExam => Judge().Passed;
    public Verdict Verdict => Judge(requireArrival: true);

    /// <summary>The examiner's decision on the events so far.</summary>
    /// <param name="requireArrival">A test is only passed at the destination.</param>
    public Verdict Judge(bool requireArrival = false)
    {
        var evs = Events.Where(Counts).ToList();
        int elim = evs.Count(e => e.Severity == Severity.Eliminatory);
        int serious = evs.Count(e => e.Severity == Severity.Serious);
        int minor = evs.Count(e => e.Severity == Severity.Minor);
        int passes = evs.Count(e => e.Severity == Severity.Pass);
        int allowance = Math.Min(MaxMinorAllowance, (int)(DistanceDriven / MetresPerFreeMinor));
        int score = Math.Clamp(100 - 25 * elim - 10 * serious - 3 * Math.Max(0, minor - allowance) + Math.Min(5, passes), 0, 100);

        var grid = new List<CompetenceResult>();
        foreach (var c in Enum.GetValues<Competence>())
        {
            var mine = evs.Where(e => CompetenceFor(e.Code) == c).ToList();
            var faults = mine.Where(e => e.Severity >= Severity.Minor).OrderByDescending(e => e.Severity).ThenBy(e => e.Time).ToList();
            int p = mine.Count(e => e.Severity == Severity.Pass);
            int s = faults.Count(e => e.Severity == Severity.Serious), m = faults.Count(e => e.Severity == Severity.Minor);
            var rating = faults.Any(e => e.Severity == Severity.Eliminatory) ? Rating.Dangerous
                : s >= 2 ? Rating.Insufficient
                : s == 1 || m >= 3 ? Rating.NeedsWork
                : m > 0 ? Rating.Acceptable
                : c == Competence.Observation && !Stats.ObservationJudged ? Rating.NotAssessed
                : p > 0 ? Rating.Good : Rating.NoRemarks;
            grid.Add(new CompetenceResult(c, rating, p, faults));
        }

        var reasons = new List<string>();
        if (requireArrival && !Finished) reasons.Add("The drive ended before the destination.");
        if (elim > 0) reasons.Add(elim == 1 ? "An eliminatory fault." : $"{elim} eliminatory faults.");
        foreach (var g in grid.Where(g => g.Rating == Rating.Insufficient))
            reasons.Add($"{RatingSubject(g.Competence)}: two or more serious faults.");
        if (score < PassMark) reasons.Add($"A score of {score}, under {PassMark}.");
        return new Verdict(score, reasons.Count == 0, allowance, grid, reasons);
    }

    /// <summary>The line of the grid as the report names it (English; the page translates it).</summary>
    public static string RatingSubject(Competence c) => c switch
    {
        Competence.Observation => "Observation",
        Competence.Signalling => "Signalling",
        Competence.Speed => "Speed and distances",
        Competence.Position => "Position and lanes",
        Competence.Priorities => "Junctions and priorities",
        Competence.Control => "Car control",
        Competence.Vulnerable => "Pedestrians and two-wheelers",
        Competence.Safety => "Safety equipment",
        _ => "Manoeuvres"
    };

    public static string RatingLabel(Rating r) => r switch
    {
        Rating.Dangerous => "Dangerous",
        Rating.Insufficient => "Insufficient",
        Rating.NeedsWork => "Needs work",
        Rating.Acceptable => "Acceptable",
        Rating.NotAssessed => "Not assessed",
        Rating.Good => "Good",
        _ => "No remarks"
    };
}
