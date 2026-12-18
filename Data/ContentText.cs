using System.Reflection;

namespace ElDriving.Data;

/// <summary>
/// The learning content kept in text files (Data/Content, embedded in the app), and its French and Arabic.
/// Translations are found by their English text, like those of the interface.
/// </summary>
public static class ContentText
{
    private static readonly Dictionary<string, (string Fr, string Ar)> Texts = new();
    private static bool _lessons;

    public static string? Translate(string language, string source)
    {
        if (language == "en") return null;
        LoadLessons();
        _ = Questions.All; _ = Signs.All;      // their static lists register their translations
        if (!Texts.TryGetValue(source, out var t)) return null;
        var text = language == "fr" ? t.Fr : t.Ar;
        return text.Length == 0 ? null : text;
    }

    /// <summary>Remembers the translations of an English text; the first ones given win.</summary>
    internal static string Add(string en, string fr, string ar) { Texts.TryAdd(en, (fr, ar)); return en; }

    /// <summary>"English|French|Arabic", or one text that is the same in every language ("60 km/h").</summary>
    internal static string Add(string line)
    {
        var p = line.Split('|');
        return p.Length switch
        {
            1 => p[0].Trim(),
            3 => Add(p[0].Trim(), p[1].Trim(), p[2].Trim()),
            _ => throw new FormatException($"Expected English|French|Arabic: {line}")
        };
    }

    internal static IEnumerable<string> Lines(string file)
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("Content." + file)
            ?? throw new FileNotFoundException($"Data/Content/{file} is not embedded in the app.");
        using var reader = new StreamReader(stream);
        while (reader.ReadLine() is { } line) yield return line;
    }

    /// <summary>
    /// lessons.fr.txt and lessons.ar.txt follow the lessons of Lessons.cs and Lessons.Licences.cs, in order:
    /// "@id", optional "T title", "S subtitle" and "M summary", then "# heading" and its HTML for each section, then "* key point".
    /// </summary>
    private static void LoadLessons()
    {
        if (_lessons) return;
        _lessons = true;
        var fr = ReadLessons("lessons.fr.txt"); var ar = ReadLessons("lessons.ar.txt");
        foreach (var (source, text) in fr) Add(source, text, ar.GetValueOrDefault(source, ""));
    }

    private static Dictionary<string, string> ReadLessons(string file)
    {
        var found = new Dictionary<string, string>();
        Lesson? lesson = null;
        int section = -1, point = 0;
        var html = new System.Text.StringBuilder();
        void Close()
        {
            if (html.Length > 0 && lesson is not null) found[lesson.Sections[section].Html] = html.ToString();
            html.Clear();
        }
        foreach (var line in Lines(file))
        {
            if (line.Length == 0) continue;
            if (line[0] == '@') { Close(); lesson = Lessons.Get(line[1..].Trim()) ?? throw new FormatException($"{file}: no lesson {line}"); section = -1; point = 0; }
            else if (lesson is null) continue;
            else if (line.StartsWith("T ")) found[lesson.Title] = line[2..];
            else if (line.StartsWith("S ")) found[lesson.Subtitle] = line[2..];
            else if (line.StartsWith("M ")) found[lesson.Summary] = line[2..];
            else if (line.StartsWith("# ")) { Close(); found[lesson.Sections[++section].Heading] = line[2..]; }
            else if (line.StartsWith("* ")) { Close(); found[lesson.KeyPoints[point++]] = line[2..]; }
            else html.Append(line).Append('\n');
        }
        Close();
        return found;
    }
}
