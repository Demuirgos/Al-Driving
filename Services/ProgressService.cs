using System.Text.Json;
using System.Text.Json.Serialization;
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
}

public sealed class ProgressData
{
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
    public HashSet<string> BookmarkedLessons { get; set; } = new();
    public HashSet<string> BookmarkedSigns { get; set; } = new();
    public HashSet<string> BookmarkedQuestions { get; set; } = new();
    public HashSet<string> QuestionReview { get; set; } = new();
    public Dictionary<string, int> QuestionAttempts { get; set; } = new();
    public Dictionary<string, int> QuestionCorrect { get; set; } = new();
    public Dictionary<string, int> QuestionMisses { get; set; } = new();
    public Dictionary<string, string> LessonNotes { get; set; } = new();
}

[JsonSerializable(typeof(ProgressData))]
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
        Data.Exams.Add(new ExamRecord { Date = DateTime.Now, Correct = correct, Total = total });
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
        if (correct)
        {
            Data.QuestionCorrect[questionId] = Data.QuestionCorrect.GetValueOrDefault(questionId) + 1;
            Data.QuestionReview.Remove(questionId);
        }
        else
        {
            Data.QuestionMisses[questionId] = Data.QuestionMisses.GetValueOrDefault(questionId) + 1;
            Data.QuestionReview.Add(questionId);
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

    public async Task ResetAsync()
    {
        Data = new();
        await SaveAsync();
    }

    /// <summary>A lesson counts as studied when it was read or its quiz was passed.</summary>
    public bool IsStudied(string lessonId) => Data.LessonsRead.Contains(lessonId) || Data.QuizBest.GetValueOrDefault(lessonId) >= 70;

    public int QuizBest(string lessonId) => Data.QuizBest.GetValueOrDefault(lessonId, -1);
}
