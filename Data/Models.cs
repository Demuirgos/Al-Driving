namespace ElDriving.Data;

public sealed record LessonSection(string Heading, string Html, IReadOnlyList<string>? Signs = null);

public sealed record Lesson(
    string Id,
    int Order,
    string Title,
    string Subtitle,
    string Emoji,
    string Summary,
    IReadOnlyList<LessonSection> Sections,
    IReadOnlyList<string> KeyPoints);

public sealed record Question(
    string Id,
    string LessonId,
    string Text,
    IReadOnlyList<string> Options,
    int Answer,
    string Explanation,
    string? Sign = null);

public sealed record SignInfo(string Code, string Name, string French, string Category, string Meaning);
