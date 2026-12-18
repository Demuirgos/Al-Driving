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

/// <summary>A question. Picture: the id of a scene picture (img/scenes) the question is about.</summary>
public sealed record Question(
    string Id,
    string LessonId,
    string Text,
    IReadOnlyList<string> Options,
    int Answer,
    string Explanation,
    string? Sign = null,
    string? Picture = null);

public sealed record SignInfo(string Code, string Name, string French, string Category, string Meaning);
