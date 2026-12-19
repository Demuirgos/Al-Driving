namespace ElDriving.Data;

public sealed record LessonSection(string Heading, string Html, IReadOnlyList<string>? Signs = null);

/// <summary>A lesson. Licences: the categories it is for ("" = everyone, otherwise letters such as "CD").</summary>
public sealed record Lesson(
    string Id,
    int Order,
    string Title,
    string Subtitle,
    string Emoji,
    string Summary,
    IReadOnlyList<LessonSection> Sections,
    IReadOnlyList<string> KeyPoints,
    string Licences = "");

/// <summary>
/// A question. Answers: the right options, one or several, as on the real paper ("1 and 3"): a choice is right only when it
/// is exactly that set. Picture: the id of a scene picture (img/scenes) the question is about. Fixed: the options keep their
/// order, for paired options ("under the arm: yes / no") as the exam centre shows them.
/// </summary>
public sealed record Question(
    string Id,
    string LessonId,
    string Text,
    IReadOnlyList<string> Options,
    IReadOnlyList<int> Answers,
    string Explanation,
    string? Sign = null,
    string? Picture = null,
    bool Fixed = false)
{
    public bool Multi => Answers.Count > 1;

    public bool IsRight(IReadOnlyCollection<int> chosen) => chosen.Count == Answers.Count && Answers.All(chosen.Contains);
}

public sealed record SignInfo(string Code, string Name, string French, string Category, string Meaning);
