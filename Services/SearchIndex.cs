using System.Globalization;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using ElDriving.Data;

namespace ElDriving.Services;

public enum SearchKind { Lesson, Sign, Question }

/// <summary>One thing that matched: a lesson section, a sign or a question.</summary>
/// <param name="Title">The heading shown for the result, in the reader's language.</param>
/// <param name="Snippet">Plain text around the first match (null when the title says it all).</param>
/// <param name="Href">Where the result leads, relative to the base address.</param>
/// <param name="Key">The lesson id, sign code or question id.</param>
public sealed record SearchHit(SearchKind Kind, string Key, string Title, string? Snippet, string Href, double Score);

/// <summary>
/// Searches the lessons, the sign catalogue and the question bank, in English and in the reader's language at once:
/// a French reader finds "priorité" by typing "priorite" or "priority". Accents, Arabic short vowels and the forms of
/// alef are ignored, and every word of the query has to match somewhere.
/// </summary>
public static class SearchIndex
{
    private sealed record Entry(SearchKind Kind, string Key, string Title, string Body, string Href, string TitleKey, string BodyKey, int Rank);

    private static readonly Dictionary<string, List<Entry>> Built = new();
    private static readonly Regex Tags = new("<[^>]+>", RegexOptions.Compiled);
    private static readonly Regex Spaces = new(@"\s+", RegexOptions.Compiled);

    /// <summary>The results for a query, best first. Translate turns English source text into the reader's language.</summary>
    public static IReadOnlyList<SearchHit> Find(string query, string language, Func<string, string> translate, IEnumerable<Lesson> course)
    {
        var words = Fold(query).Split(' ', StringSplitOptions.RemoveEmptyEntries).Where(w => w.Length > 0).Distinct().ToArray();
        if (words.Length == 0 || words.All(w => w.Length < 2)) return [];

        var lessons = course.Select(l => l.Id).ToHashSet();
        var hits = new List<SearchHit>();
        foreach (var e in Entries(language, translate))
        {
            if (e.Kind != SearchKind.Sign && !lessons.Contains(LessonOf(e))) continue;
            double score = 0;
            bool all = true;
            foreach (var w in words)
            {
                int inTitle = e.TitleKey.IndexOf(w, StringComparison.Ordinal);
                int inBody = inTitle >= 0 ? -1 : e.BodyKey.IndexOf(w, StringComparison.Ordinal);
                if (inTitle < 0 && inBody < 0) { all = false; break; }
                // A match in the title is worth more, and more again at the start of a word.
                score += inTitle >= 0 ? 3 : 1;
                var key = inTitle >= 0 ? e.TitleKey : e.BodyKey;
                int at = inTitle >= 0 ? inTitle : inBody;
                if (at == 0 || key[at - 1] == ' ') score += 1;
            }
            if (!all) continue;
            score -= e.Rank * 0.01;
            hits.Add(new SearchHit(e.Kind, e.Key, e.Title, Snippet(e, words), e.Href, score));
        }
        return hits.OrderByDescending(h => h.Score).ThenBy(h => h.Kind).ToList();
    }

    private static string LessonOf(Entry e) => e.Kind == SearchKind.Question ? Questions.Get(e.Key)?.LessonId ?? "" : e.Key.Split('#')[0];

    private static List<Entry> Entries(string language, Func<string, string> translate)
    {
        lock (Built)
        {
            if (Built.TryGetValue(language, out var cached)) return cached;
            var list = new List<Entry>();
            void Add(SearchKind kind, string key, string title, string body, string href, string englishTitle, string englishBody, int rank) =>
                list.Add(new Entry(kind, key, title, body, href, Fold(title + " " + englishTitle), Fold(body + " " + englishBody), rank));

            foreach (var lesson in Lessons.All.Concat(Lessons.Licences))
            {
                Add(SearchKind.Lesson, lesson.Id, translate(lesson.Title),
                    string.Join(" · ", new[] { translate(lesson.Summary) }.Concat(lesson.KeyPoints.Select(translate))),
                    $"lessons/{lesson.Id}", lesson.Title, lesson.Summary + " " + string.Join(" ", lesson.KeyPoints), 0);
                for (int i = 0; i < lesson.Sections.Count; i++)
                {
                    var s = lesson.Sections[i];
                    Add(SearchKind.Lesson, $"{lesson.Id}#{i + 1}", $"{translate(lesson.Title)} · {translate(s.Heading)}", Plain(translate(s.Html)),
                        $"lessons/{lesson.Id}#part-{i + 1}", s.Heading, Plain(s.Html), 1);
                }
            }
            foreach (var sign in Signs.All)
            {
                var name = language == "fr" ? sign.French : translate(sign.Name);
                Add(SearchKind.Sign, sign.Code, name, translate(sign.Meaning), $"signs?sign={sign.Code}",
                    sign.Name + " " + sign.French + " " + sign.Code.Replace('-', ' '), sign.Meaning + " " + translate(sign.Category), 0);
            }
            foreach (var q in Questions.All.Where(q => !q.Id.StartsWith("sign-", StringComparison.Ordinal)))
            {
                var answer = string.Join(" · ", q.Answers.Select(a => translate(q.Options[a])));
                Add(SearchKind.Question, q.Id, translate(q.Text), $"{answer} — {translate(q.Explanation)}", $"quiz/{q.LessonId}",
                    q.Text, string.Join(" ", q.Options) + " " + q.Explanation, 2);
            }
            Built[language] = list;
            return list;
        }
    }

    /// <summary>A bit of the body around the first word found there, or the start of the body.</summary>
    private static string? Snippet(Entry e, string[] words)
    {
        if (e.Body.Length == 0) return null;
        var (folded, map) = FoldWithMap(e.Body);
        int at = words.Select(w => folded.IndexOf(w, StringComparison.Ordinal)).Where(i => i >= 0).DefaultIfEmpty(-1).Min();
        const int Before = 60, Length = 190;
        int start = at < 0 ? 0 : Math.Max(0, map[at] - Before);
        if (start > 0)
        {
            int space = e.Body.IndexOf(' ', start);
            if (space > 0 && space < start + 20) start = space + 1;
        }
        int end = Math.Min(e.Body.Length, start + Length);
        if (end < e.Body.Length)
        {
            int space = e.Body.LastIndexOf(' ', end);
            if (space > start + Length / 2) end = space;
        }
        return (start > 0 ? "…" : "") + e.Body[start..end].Trim() + (end < e.Body.Length ? "…" : "");
    }

    public static string Plain(string html) => Spaces.Replace(WebUtility.HtmlDecode(Tags.Replace(html, " ")), " ").Trim();

    /// <summary>Lower case, no accents, no Arabic short vowels or tatweel, one alef and one yeh, words split on punctuation.</summary>
    public static string Fold(string text) => FoldWithMap(text).Folded;

    /// <summary>The folded text, and for each of its characters the position in the original text it came from.</summary>
    public static (string Folded, int[] Map) FoldWithMap(string text)
    {
        var sb = new StringBuilder(text.Length);
        var map = new List<int>(text.Length);
        for (int i = 0; i < text.Length; i++)
        {
            foreach (var c in text[i].ToString().Normalize(NormalizationForm.FormD))
            {
                var cat = CharUnicodeInfo.GetUnicodeCategory(c);
                if (cat == UnicodeCategory.NonSpacingMark || c == 'ـ') continue;
                char f = c switch
                {
                    'أ' or 'إ' or 'آ' or 'ٱ' => 'ا',
                    'ى' => 'ي',
                    'ة' => 'ه',
                    'œ' or 'Œ' => 'o',
                    _ when char.IsLetterOrDigit(c) => char.ToLowerInvariant(c),
                    _ => ' ',
                };
                sb.Append(f);
                map.Add(i);
            }
        }
        return (sb.ToString(), map.ToArray());
    }
}
