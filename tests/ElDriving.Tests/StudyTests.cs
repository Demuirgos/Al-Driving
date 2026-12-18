using ElDriving.Data;
using ElDriving.Services;

namespace ElDriving.Tests;

/// <summary>The study side's own logic: the course search and the daily goal's streak.</summary>
public class SearchTests
{
    private static string English(string s) => s;
    private static string French(string s) => ContentText.Translate("fr", s) ?? s;

    [Fact]
    public void Folding_ignores_case_accents_punctuation_and_arabic_vowels()
    {
        Assert.Equal("priorite a droite", SearchIndex.Fold("Priorité à droite"));
        Assert.Equal("arret obligatoire  ", SearchIndex.Fold("Arrêt obligatoire !"));
        Assert.Equal(SearchIndex.Fold("امان"), SearchIndex.Fold("أَمان"));
        Assert.Equal(SearchIndex.Fold("مدارة"), SearchIndex.Fold("مداره"));
    }

    [Fact]
    public void The_fold_map_points_back_into_the_original_text()
    {
        var (folded, map) = SearchIndex.FoldWithMap("Été sûr");
        Assert.Equal(folded.Length, map.Length);
        Assert.Equal("ete sur", folded);
        Assert.Equal(4, map[folded.IndexOf("sur", StringComparison.Ordinal)]);
    }

    [Fact]
    public void Roundabout_finds_the_lesson_section_the_signs_and_the_questions()
    {
        var hits = SearchIndex.Find("roundabout", "en", English, Lessons.For("B"));
        Assert.Contains(hits, h => h.Kind == SearchKind.Sign && h.Key == "roundabout-mandatory");
        Assert.Contains(hits, h => h.Kind == SearchKind.Sign && h.Key == "danger-roundabout");
        Assert.Contains(hits, h => h.Kind == SearchKind.Lesson && h.Href.StartsWith("lessons/priorities#part-", StringComparison.Ordinal));
        Assert.Contains(hits, h => h.Kind == SearchKind.Question);
        Assert.All(hits, h => Assert.False(h.Key.StartsWith("sign-", StringComparison.Ordinal), "sign questions repeat the sign itself"));
    }

    [Fact]
    public void Every_word_of_the_query_must_match()
    {
        var both = SearchIndex.Find("roundabout exit", "en", English, Lessons.For("B"));
        var one = SearchIndex.Find("roundabout", "en", English, Lessons.For("B"));
        Assert.NotEmpty(both);
        Assert.True(both.Count < one.Count);
        Assert.Empty(SearchIndex.Find("roundabout zzqqxx", "en", English, Lessons.For("B")));
    }

    [Fact]
    public void A_french_reader_finds_french_words_typed_without_accents_and_english_ones()
    {
        var french = SearchIndex.Find("priorite a droite", "fr", French, Lessons.For("B"));
        Assert.Contains(french, h => h.Kind == SearchKind.Lesson && h.Key.StartsWith("priorities", StringComparison.Ordinal));
        var english = SearchIndex.Find("priority to the right", "fr", French, Lessons.For("B"));
        Assert.Contains(english, h => h.Kind == SearchKind.Lesson && h.Key.StartsWith("priorities", StringComparison.Ordinal));
    }

    [Fact]
    public void Lessons_of_another_licence_are_left_out()
    {
        var heavy = Lessons.Get("heavy")!;
        Assert.DoesNotContain(SearchIndex.Find(heavy.Title, "en", English, Lessons.For("B")), h => h.Key.StartsWith("heavy", StringComparison.Ordinal));
        Assert.Contains(SearchIndex.Find(heavy.Title, "en", English, Lessons.For("C")), h => h.Key == "heavy");
    }

    [Fact]
    public void Title_matches_come_first_and_the_snippet_shows_the_match()
    {
        var hits = SearchIndex.Find("fog", "en", English, Lessons.For("B"));
        Assert.NotEmpty(hits);
        var first = hits[0];
        Assert.Contains("fog", SearchIndex.Fold(first.Title + " " + first.Snippet), StringComparison.Ordinal);
        var withSnippet = hits.First(h => h.Snippet is not null && SearchIndex.Fold(h.Snippet).Contains("fog", StringComparison.Ordinal));
        Assert.True(withSnippet.Snippet!.Length <= 200);
    }

    [Fact]
    public void Queries_too_short_to_mean_anything_find_nothing()
    {
        Assert.Empty(SearchIndex.Find("", "en", English, Lessons.For("B")));
        Assert.Empty(SearchIndex.Find("  a ", "en", English, Lessons.For("B")));
    }
}

public class StreakTests
{
    private static readonly DateTime Today = new(2026, 12, 18, 9, 30, 0);

    private static Func<DateTime, int> Days(params (int DaysAgo, int Answered)[] days) =>
        day => days.Where(d => Today.Date.AddDays(-d.DaysAgo) == day.Date).Sum(d => d.Answered);

    [Fact]
    public void Today_counts_once_the_goal_is_met()
    {
        Assert.Equal(3, StudyStreak.Length(Days((0, 10), (1, 12), (2, 10)), 10, Today));
    }

    [Fact]
    public void Before_today_is_done_the_streak_to_yesterday_stays_alive()
    {
        Assert.Equal(2, StudyStreak.Length(Days((0, 4), (1, 12), (2, 10)), 10, Today));
    }

    [Fact]
    public void A_missed_day_ends_the_streak()
    {
        Assert.Equal(1, StudyStreak.Length(Days((0, 10), (2, 10), (3, 10)), 10, Today));
        Assert.Equal(0, StudyStreak.Length(Days((2, 10)), 10, Today));
    }

    [Fact]
    public void No_goal_no_streak()
    {
        Assert.Equal(0, StudyStreak.Length(Days((0, 50), (1, 50)), 0, Today));
    }
}
