using System.Text.Json;
using System.Text.Json.Serialization;
using ElDriving.Data;
using Microsoft.JSInterop;

namespace ElDriving.Services;

public sealed class DriveRecord
{
    public DateTime Date { get; set; }
    public int Score { get; set; }
    public bool Passed { get; set; }
    public double Seconds { get; set; }
    public double Distance { get; set; }
    public int Eliminatory { get; set; }
    public int Serious { get; set; }
    public int Minor { get; set; }
    public int Passes { get; set; }
    public int Seed { get; set; }
}

public sealed class ExamRecord
{
    public DateTime Date { get; set; }
    public int Correct { get; set; }
    public int Total { get; set; }
    public string Licence { get; set; } = "B";
}

/// <summary>Where a missed question stands in its spaced review: right answers in a row, and when to ask it again.</summary>
public sealed class ReviewItem
{
    public int Stage { get; set; }
    public DateTime Due { get; set; }
}

/// <summary>The file a learner downloads to keep or move their progress.</summary>
public sealed class ProgressBackup
{
    public string App { get; set; } = "";
    public int Version { get; set; }
    public DateTime Saved { get; set; }
    public ProgressData? Progress { get; set; }
}

public sealed class ProgressData
{
    /// <summary>The licence category studied for: B, A, C or D.</summary>
    public string Licence { get; set; } = "B";
    public HashSet<string> LessonsRead { get; set; } = new();
    public Dictionary<string, int> QuizBest { get; set; } = new();
    public List<ExamRecord> Exams { get; set; } = new();
    public List<DriveRecord> Drives { get; set; } = new();
    /// <summary>Per-lesson tally of live-drive outcomes: lesson -> [passes, faults].</summary>
    public Dictionary<string, int[]> DriveByLesson { get; set; } = new();
    /// <summary>Best stars (0–3) earned in each practice drill.</summary>
    public Dictionary<string, int> DrillBest { get; set; } = new();
    /// <summary>How many times each practice drill was driven.</summary>
    public Dictionary<string, int> DrillRuns { get; set; } = new();
    /// <summary>Latest result in each situation of the guided drive: 0 wrong, 1 answered right, 2 driven right.</summary>
    public Dictionary<string, int> Situations { get; set; } = new();
    /// <summary>The trip under way: the situations already handled, with the wrong answers tried before the right one.</summary>
    public Dictionary<string, int> TripDone { get; set; } = new();
    public HashSet<string> BookmarkedLessons { get; set; } = new();
    public HashSet<string> BookmarkedSigns { get; set; } = new();
    public HashSet<string> BookmarkedQuestions { get; set; } = new();
    /// <summary>The missed questions of older versions, moved to <see cref="Reviews"/> when loaded.</summary>
    public HashSet<string> QuestionReview { get; set; } = new();
    public Dictionary<string, ReviewItem> Reviews { get; set; } = new();
    public Dictionary<string, int> QuestionAttempts { get; set; } = new();
    public Dictionary<string, int> QuestionCorrect { get; set; } = new();
    public Dictionary<string, int> QuestionMisses { get; set; } = new();
    public Dictionary<string, string> LessonNotes { get; set; } = new();
    /// <summary>Questions answered on each day (yyyy-MM-dd, local time), for the daily goal and the streak.</summary>
    public Dictionary<string, int> DailyAnswers { get; set; } = new();
    /// <summary>Questions to answer each day; 0 turns the goal off.</summary>
    public int DailyGoal { get; set; } = 10;
}

[JsonSerializable(typeof(ProgressData))]
[JsonSerializable(typeof(ProgressBackup))]
internal partial class ProgressJsonContext : JsonSerializerContext;

/// <summary>Stores the learner's progress in the browser's localStorage.</summary>
public sealed class ProgressService(IJSRuntime js)
{
    private const string Key = "eldriving.progress.v1";
    public ProgressData Data { get; private set; } = new();
    public bool Loaded { get; private set; }
    public event Action? Changed;

    public async Task LoadAsync()
    {
        if (Loaded) return;
        try
        {
            var json = await js.InvokeAsync<string?>("localStorage.getItem", Key);
            if (!string.IsNullOrEmpty(json))
                Data = JsonSerializer.Deserialize(json, ProgressJsonContext.Default.ProgressData) ?? new();
        }
        catch
        {
            Data = new();
        }
        Repair(Data);
        Loaded = true;
    }

    public async Task SaveAsync()
    {
        var json = JsonSerializer.Serialize(Data, ProgressJsonContext.Default.ProgressData);
        await js.InvokeVoidAsync("localStorage.setItem", Key, json);
        Changed?.Invoke();
    }

    public async Task MarkReadAsync(string lessonId)
    {
        if (Data.LessonsRead.Add(lessonId)) await SaveAsync();
    }

    public async Task RecordQuizAsync(string lessonId, int percent)
    {
        if (!Data.QuizBest.TryGetValue(lessonId, out var best) || percent > best)
        {
            Data.QuizBest[lessonId] = percent;
            await SaveAsync();
        }
    }

    public async Task RecordExamAsync(int correct, int total)
    {
        Data.Exams.Add(new ExamRecord { Date = DateTime.Now, Correct = correct, Total = total, Licence = Data.Licence });
        await SaveAsync();
    }

    public async Task RecordDriveAsync(DriveRecord record, IEnumerable<(string lesson, bool pass)> outcomes)
    {
        Data.Drives.Add(record);
        foreach (var (lesson, pass) in outcomes)
        {
            if (!Data.DriveByLesson.TryGetValue(lesson, out var t)) Data.DriveByLesson[lesson] = t = new int[2];
            t[pass ? 0 : 1]++;
        }
        await SaveAsync();
    }

    public async Task RecordDrillAsync(string drillId, int stars)
    {
        Data.DrillRuns[drillId] = Data.DrillRuns.GetValueOrDefault(drillId) + 1;
        if (stars > Data.DrillBest.GetValueOrDefault(drillId, -1)) Data.DrillBest[drillId] = stars;
        await SaveAsync();
    }

    public async Task RecordSituationAsync(string situationId, int result)
    {
        Data.Situations[situationId] = result;
        await SaveAsync();
    }

    /// <summary>Latest result in a situation of the guided drive (0 wrong, 1 answered right, 2 driven right), or -1 when it was never met.</summary>
    public int SituationResult(string situationId) => Data.Situations.GetValueOrDefault(situationId, -1);

    /// <summary>A situation of the trip handled, after this many wrong answers (it also counts as a guided-drive result).</summary>
    public async Task RecordTripStopAsync(string situationId, int wrong)
    {
        Data.TripDone[situationId] = wrong;
        Data.Situations[situationId] = wrong == 0 ? 1 : 0;
        await SaveAsync();
    }

    /// <summary>Starts the trip again from the beginning.</summary>
    public async Task ResetTripAsync()
    {
        Data.TripDone.Clear();
        await SaveAsync();
    }

    public async Task<bool> ToggleLessonBookmarkAsync(string lessonId)
    {
        var isBookmarked = !Data.BookmarkedLessons.Remove(lessonId);
        if (isBookmarked) Data.BookmarkedLessons.Add(lessonId);
        await SaveAsync();
        return isBookmarked;
    }

    public async Task<bool> ToggleSignBookmarkAsync(string signCode)
    {
        var isBookmarked = !Data.BookmarkedSigns.Remove(signCode);
        if (isBookmarked) Data.BookmarkedSigns.Add(signCode);
        await SaveAsync();
        return isBookmarked;
    }

    public async Task<bool> ToggleQuestionBookmarkAsync(string questionId)
    {
        var isBookmarked = !Data.BookmarkedQuestions.Remove(questionId);
        if (isBookmarked) Data.BookmarkedQuestions.Add(questionId);
        await SaveAsync();
        return isBookmarked;
    }

    public async Task RecordQuestionAnswerAsync(string questionId, bool correct)
    {
        Data.QuestionAttempts[questionId] = Data.QuestionAttempts.GetValueOrDefault(questionId) + 1;
        var today = DayKey(DateTime.Now);
        Data.DailyAnswers[today] = Data.DailyAnswers.GetValueOrDefault(today) + 1;
        if (correct)
        {
            Data.QuestionCorrect[questionId] = Data.QuestionCorrect.GetValueOrDefault(questionId) + 1;
            // Asked again only when it is due: answering it five times in one evening teaches nothing more.
            if (Data.Reviews.TryGetValue(questionId, out var item) && item.Due <= DateTime.Now)
            {
                if (++item.Stage > ReviewDays.Length) Data.Reviews.Remove(questionId);
                else item.Due = DateTime.Now.Date.AddDays(ReviewDays[item.Stage - 1]);
            }
        }
        else
        {
            Data.QuestionMisses[questionId] = Data.QuestionMisses.GetValueOrDefault(questionId) + 1;
            Data.Reviews[questionId] = new ReviewItem { Due = DateTime.Now };
        }
        await SaveAsync();
    }

    public async Task SaveLessonNoteAsync(string lessonId, string note)
    {
        var normalized = note.Trim();
        if (normalized.Length == 0) Data.LessonNotes.Remove(lessonId);
        else Data.LessonNotes[lessonId] = normalized;
        await SaveAsync();
    }

    public bool IsLessonBookmarked(string lessonId) => Data.BookmarkedLessons.Contains(lessonId);

    public bool IsSignBookmarked(string signCode) => Data.BookmarkedSigns.Contains(signCode);

    public bool IsQuestionBookmarked(string questionId) => Data.BookmarkedQuestions.Contains(questionId);

    public int QuestionMissCount(string questionId) => Data.QuestionMisses.GetValueOrDefault(questionId);

    public string LessonNote(string lessonId) => Data.LessonNotes.GetValueOrDefault(lessonId, "");

    /// <summary>Best stars in a drill, or -1 when it was never driven.</summary>
    public int DrillBest(string drillId) => Data.DrillBest.GetValueOrDefault(drillId, -1);

    // ---- spaced review

    /// <summary>Days until a missed question comes back after the first, second… right answer; one more right answer clears it.</summary>
    public static readonly int[] ReviewDays = [1, 3, 7, 14];

    /// <summary>The missed questions to answer today, the most missed first.</summary>
    public IEnumerable<Question> DueQuestions => Data.Reviews.Where(r => r.Value.Due <= DateTime.Now)
        .Select(r => Questions.Get(r.Key)).OfType<Question>().OrderByDescending(q => QuestionMissCount(q.Id));
    public int DueCount => DueQuestions.Count();
    /// <summary>Whether a question (or a sign, through its question) is waiting to be answered again today.</summary>
    public bool IsDue(string questionId) => Data.Reviews.TryGetValue(questionId, out var r) && r.Due <= DateTime.Now;
    /// <summary>Missed questions that come back on a later day.</summary>
    public int WaitingCount => Data.Reviews.Count(r => r.Value.Due > DateTime.Now && Questions.Get(r.Key) is not null);
    public DateTime? NextReview => Data.Reviews.Where(r => r.Value.Due > DateTime.Now && Questions.Get(r.Key) is not null).Select(r => (DateTime?)r.Value.Due).Min();

    // ---- daily goal and streak

    public static readonly int[] DailyGoals = [0, 5, 10, 20, 40];
    private static string DayKey(DateTime day) => day.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);

    public int AnsweredOn(DateTime day) => Data.DailyAnswers.GetValueOrDefault(DayKey(day));
    public int AnsweredToday => AnsweredOn(DateTime.Now);
    public bool GoalMetToday => Data.DailyGoal > 0 && AnsweredToday >= Data.DailyGoal;

    /// <summary>Days in a row on which the goal was met (see <see cref="StudyStreak.Length"/>).</summary>
    public int Streak => StudyStreak.Length(AnsweredOn, Data.DailyGoal, DateTime.Now);

    public async Task SetDailyGoalAsync(int goal)
    {
        if (!DailyGoals.Contains(goal) || goal == Data.DailyGoal) return;
        Data.DailyGoal = goal;
        await SaveAsync();
    }

    // ---- licence and course

    public IReadOnlyList<Lesson> Course => Lessons.For(Data.Licence);
    public IEnumerable<Question> Pool => Course.SelectMany(l => Questions.ForLesson(l.Id));
    public int TimesSeen(string questionId) => Data.QuestionAttempts.GetValueOrDefault(questionId);

    public async Task SetLicenceAsync(string licence)
    {
        if (ExamRules.Licences.All(l => l.Code != licence) || licence == Data.Licence) return;
        Data.Licence = licence;
        await SaveAsync();
    }

    // ---- backup

    private const string BackupApp = "ElDriving";

    public string Export() => JsonSerializer.Serialize(
        new ProgressBackup { App = BackupApp, Version = 1, Saved = DateTime.Now, Progress = Data }, ProgressJsonContext.Default.ProgressBackup);

    /// <summary>Reads a backup without applying it, or returns null when the text is not one.</summary>
    public static ProgressBackup? ReadBackup(string json)
    {
        try
        {
            var backup = JsonSerializer.Deserialize(json, ProgressJsonContext.Default.ProgressBackup);
            if (backup is not { App: BackupApp, Version: 1, Progress: not null }) return null;
            Repair(backup.Progress);
            return backup;
        }
        catch (JsonException) { return null; }
    }

    /// <summary>Replaces the progress of this device with that of a backup.</summary>
    public async Task RestoreAsync(ProgressBackup backup)
    {
        Data = backup.Progress!;
        await SaveAsync();
    }

    /// <summary>Brings data from an older version or an edited file into a state the app can rely on.</summary>
    private static void Repair(ProgressData d)
    {
        d.LessonsRead ??= new(); d.QuizBest ??= new(); d.Exams ??= new(); d.Drives ??= new(); d.DriveByLesson ??= new(); d.DrillBest ??= new(); d.DrillRuns ??= new();
        d.Situations ??= new(); d.TripDone ??= new(); d.BookmarkedLessons ??= new(); d.BookmarkedSigns ??= new(); d.BookmarkedQuestions ??= new(); d.QuestionReview ??= new();
        d.Reviews ??= new(); d.QuestionAttempts ??= new(); d.QuestionCorrect ??= new(); d.QuestionMisses ??= new(); d.LessonNotes ??= new();
        d.DailyAnswers ??= new();
        if (!DailyGoals.Contains(d.DailyGoal)) d.DailyGoal = 10;
        // A year of days is plenty for a streak; older ones are dropped so the saved progress does not keep growing.
        var oldest = DayKey(DateTime.Now.AddDays(-400));
        foreach (var key in d.DailyAnswers.Keys.Where(k => string.CompareOrdinal(k, oldest) < 0).ToList()) d.DailyAnswers.Remove(key);
        d.Exams.RemoveAll(e => e is null); d.Drives.RemoveAll(e => e is null);
        foreach (var key in d.DriveByLesson.Where(kv => kv.Value is not { Length: 2 }).Select(kv => kv.Key).ToList()) d.DriveByLesson.Remove(key);
        foreach (var key in d.Reviews.Where(kv => kv.Value is null).Select(kv => kv.Key).ToList()) d.Reviews.Remove(key);
        if (ExamRules.Licences.All(l => l.Code != d.Licence)) d.Licence = "B";
        foreach (var id in d.QuestionReview) d.Reviews.TryAdd(id, new ReviewItem { Due = DateTime.Now });
        d.QuestionReview.Clear();
    }

    public async Task ResetAsync()
    {
        Data = new() { Licence = Data.Licence };
        await SaveAsync();
    }

    /// <summary>A lesson counts as studied when it was read or its quiz was passed.</summary>
    public bool IsStudied(string lessonId) => Data.LessonsRead.Contains(lessonId) || Data.QuizBest.GetValueOrDefault(lessonId) >= 70;

    public int QuizBest(string lessonId) => Data.QuizBest.GetValueOrDefault(lessonId, -1);

    // ---- weak topics and the drills that practise them

    /// <summary>Accuracy below this, over at least <see cref="WeakMinAnswers"/> answers, makes a topic weak.</summary>
    public const int WeakAccuracy = 70, WeakMinAnswers = 3;

    /// <summary>Answers given on a lesson's questions, and how many were right.</summary>
    public (int Attempts, int Correct) TopicAnswers(string lessonId)
    {
        int attempts = 0, correct = 0;
        foreach (var q in Questions.ForLesson(lessonId))
        {
            attempts += Data.QuestionAttempts.GetValueOrDefault(q.Id);
            correct += Data.QuestionCorrect.GetValueOrDefault(q.Id);
        }
        return (attempts, correct);
    }

    /// <summary>Percent of right answers on a lesson's questions, or null when too few were answered to tell.</summary>
    public int? TopicAccuracy(string lessonId)
    {
        var (attempts, correct) = TopicAnswers(lessonId);
        return attempts < WeakMinAnswers ? null : correct * 100 / attempts;
    }

    public bool IsWeakTopic(string lessonId) => TopicAccuracy(lessonId) is { } a && a < WeakAccuracy;

    /// <summary>Drills for the weakest topics of the course that are not mastered yet, weakest topic first.</summary>
    public IEnumerable<(Sim.Drill Drill, int Accuracy)> SuggestedDrills() =>
        Course.Select(l => (Lesson: l, Accuracy: TopicAccuracy(l.Id)))
            .Where(t => t.Accuracy < WeakAccuracy)
            .OrderBy(t => t.Accuracy)
            .SelectMany(t => Sim.Drills.ForLesson(t.Lesson.Id).Where(d => DrillBest(d.Id) < 3).Take(1).Select(d => (d, t.Accuracy!.Value)));
}
