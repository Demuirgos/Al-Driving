namespace ElDriving.Data;

/// <summary>
/// The question bank. The questions themselves are in Data/Content/questions-*.txt, in three languages:
///
///   @lesson-id
///   8 sign=stop pic=quiz-right fixed  number, then the sign or the picture it is about, and "fixed" to keep the order (all optional)
///   Question?|Question ?|سؤال؟
///   +right answer|…|…                 one or several, as the paper's "1 and 3"
///   -wrong answer|…|…
///   !explanation|…|…
///
/// The answers are shuffled when shown, unless the question is "fixed". tools/check-content.mjs checks the files.
/// Every sign also gets a question of its own, "what does this sign mean?", made from the sign catalogue.
/// </summary>
public static class Questions
{
    private static readonly string[] Files = ["questions-core.txt", "questions-more.txt", "questions-pictures.txt", "questions-licences.txt", "questions-exam.txt"];

    public static IReadOnlyList<Question> All { get; } = Files.SelectMany(Read).Concat(FromSigns()).ToList();

    private static readonly Dictionary<string, Question> ById = All.ToDictionary(q => q.Id);
    private static readonly ILookup<string, Question> ByLesson = All.ToLookup(q => q.LessonId);

    public static Question? Get(string id) => ById.GetValueOrDefault(id);

    public static IEnumerable<Question> ForLesson(string id) => ByLesson[id];

    private static IEnumerable<Question> Read(string file)
    {
        string lesson = "", id = "", text = "", explanation = "";
        string? sign = null, picture = null;
        bool keep = false;
        var options = new List<string>();
        var answers = new List<int>();
        foreach (var raw in ContentText.Lines(file).Append(""))
        {
            var line = raw.Trim();
            if (line.StartsWith("//")) continue;     // a comment
            if (line.Length == 0)
            {
                if (text.Length > 0)
                {
                    if (answers.Count == 0 || answers.Count == options.Count || options.Count < 2 || explanation.Length == 0) throw new FormatException($"{file}: question {lesson}-{id} is incomplete.");
                    yield return new Question($"{lesson}-{id}", lesson, text, options.ToArray(), answers.ToArray(), explanation, sign, picture, keep);
                }
                text = explanation = ""; sign = picture = null; keep = false; options.Clear(); answers.Clear();
                continue;
            }
            switch (line[0])
            {
                case '@': lesson = line[1..]; break;
                case '+': answers.Add(options.Count); options.Add(ContentText.Add(line[1..])); break;
                case '-': options.Add(ContentText.Add(line[1..])); break;
                case '!': explanation = ContentText.Add(line[1..]); break;
                case >= '0' and <= '9' when text.Length == 0 && !line.Contains('|'):
                    var parts = line.Split(' ', StringSplitOptions.RemoveEmptyEntries);
                    id = parts[0];
                    foreach (var p in parts.Skip(1))
                        if (p.StartsWith("sign=")) sign = p[5..]; else if (p.StartsWith("pic=")) picture = p[4..]; else if (p == "fixed") keep = true;
                    break;
                default: text = ContentText.Add(line); break;
            }
        }
    }

    private static IEnumerable<Question> FromSigns()
    {
        var text = ContentText.Add("What does this sign or marking mean?", "Que signifie ce panneau ou ce marquage ?", "ما معنى هذه الإشارة أو العلامة؟");
        foreach (var family in Signs.All.GroupBy(s => s.Category))
        {
            var signs = family.ToList();
            for (int i = 0; i < signs.Count; i++)
            {
                // Three others of the same family, always the same ones, and never one that says nearly the same thing.
                var options = new List<string> { signs[i].Name };
                for (int step = 1; options.Count < 4 && step < signs.Count; step++)
                {
                    var other = signs[(i + step * 3) % signs.Count];
                    if (!options.Contains(other.Name) && other.Code != signs[i].Code) options.Add(other.Name);
                }
                for (int step = 1; options.Count < 4 && step < signs.Count; step++)
                    if (signs[(i + step) % signs.Count].Name is var name && !options.Contains(name)) options.Add(name);
                yield return new Question($"sign-{signs[i].Code}", "signs", text, options, [0], signs[i].Meaning, signs[i].Code);
            }
        }
    }
}
