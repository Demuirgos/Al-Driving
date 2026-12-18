namespace ElDriving.Services;

/// <summary>The daily goal's streak, apart from storage so that it can be tested.</summary>
public static class StudyStreak
{
    /// <summary>
    /// Days in a row on which at least <paramref name="goal"/> questions were answered. Today counts once the goal is met;
    /// until then a streak that ran to yesterday is still alive, so it does not drop to zero first thing in the morning.
    /// </summary>
    public static int Length(Func<DateTime, int> answeredOn, int goal, DateTime today)
    {
        if (goal <= 0) return 0;
        today = today.Date;
        var day = answeredOn(today) >= goal ? today : today.AddDays(-1);
        int n = 0;
        while (answeredOn(day) >= goal) { n++; day = day.AddDays(-1); }
        return n;
    }
}
