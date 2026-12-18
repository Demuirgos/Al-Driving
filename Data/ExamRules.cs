namespace ElDriving.Data;

/// <summary>
/// The theory exam, as the NARSA describes it (narsa-securiteroutiere.ma, "Examen du permis de conduire"): 40 questions and 32 right
/// answers for category B, 46 and 38 for the others. The time per question and the share of each topic are not published:
/// those below are this app's own.
/// </summary>
public static class ExamRules
{
    public sealed record Licence(string Code, string Name, string Emoji);

    public static IReadOnlyList<Licence> Licences { get; } =
    [
        new("B", "Cars (B)", "🚗"), new("A", "Motorcycles (A1, A)", "🏍️"), new("C", "Goods vehicles (C)", "🚚"), new("D", "Buses and coaches (D)", "🚌"),
    ];

    public static int Count(string licence) => licence == "B" ? 40 : 46;

    /// <summary>Right answers needed to pass a paper of that length.</summary>
    public static int PassMark(int total) => total == 46 ? 38 : (int)Math.Ceiling(total * 0.8);

    private static readonly (string Lesson, int B, int Other)[] Share =
    [
        ("basics", 2, 1), ("signs", 6, 5), ("priorities", 6, 5), ("speed", 3, 3), ("sharing", 4, 3), ("vulnerable", 3, 3), ("emergency", 2, 2),
        ("safety", 3, 3), ("observation", 2, 1), ("motorway", 2, 2), ("country", 2, 2), ("weather", 2, 2), ("parking", 3, 2),
    ];

    /// <summary>A paper with a fixed share of every topic, taking first the questions seen least often.</summary>
    public static List<Question> Draw(string licence, Func<string, int> timesSeen)
    {
        var paper = new List<Question>();
        void Take(IEnumerable<Question> from, int n) => paper.AddRange(Freshest(from.Where(q => !paper.Contains(q)), timesSeen).Take(n));

        foreach (var (lesson, b, other) in Share)
        {
            int n = licence == "B" ? b : other;
            if (lesson == "signs")
            {
                // Half "what does it mean", half about using the signs: the catalogue would otherwise swamp the rest.
                Take(Questions.ForLesson(lesson).Where(q => q.Id.StartsWith("sign-")), n / 2);
                Take(Questions.ForLesson(lesson).Where(q => !q.Id.StartsWith("sign-")), n - n / 2);
            }
            else Take(Questions.ForLesson(lesson), n);
        }
        // The vehicle's own lessons fill the rest of the paper.
        var own = Lessons.For(licence).Where(l => l.Licences.Length > 0).ToList();
        int left = Count(licence) - paper.Count;
        for (int i = 0; i < own.Count; i++) Take(Questions.ForLesson(own[i].Id), (left + i) / own.Count);
        Take(Lessons.For(licence).SelectMany(l => Questions.ForLesson(l.Id)), Count(licence) - paper.Count);
        return paper.OrderBy(_ => Random.Shared.Next()).ToList();
    }

    public static IEnumerable<Question> Freshest(IEnumerable<Question> from, Func<string, int> timesSeen) =>
        from.Select(q => (q, Seen: timesSeen(q.Id), Dice: Random.Shared.Next())).OrderBy(x => x.Seen).ThenBy(x => x.Dice).Select(x => x.q);
}
