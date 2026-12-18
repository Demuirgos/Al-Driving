using ElDriving.Data;

namespace ElDriving.Tests;

/// <summary>The vehicle checks (/checks): the cockpit drill's rules and the stations' questions.</summary>
public class ChecksTests
{
    private static List<string> GoodOrder => VehicleChecks.Cockpit.Select(s => s.Id).ToList();

    [Fact]
    public void The_suggested_cockpit_order_breaks_no_rule()
    {
        Assert.Empty(VehicleChecks.Broken(GoodOrder));
    }

    [Fact]
    public void Every_cockpit_rule_names_real_steps()
    {
        var ids = GoodOrder.ToHashSet();
        Assert.All(VehicleChecks.CockpitRules, r => { Assert.Contains(r.First, ids); Assert.Contains(r.Then, ids); });
        Assert.Equal(ids.Count, VehicleChecks.Cockpit.Count);
    }

    [Fact]
    public void Starting_the_engine_first_and_the_mirrors_before_the_seat_are_caught()
    {
        var order = GoodOrder;
        order.Remove("start"); order.Insert(0, "start");
        Assert.Contains(VehicleChecks.Broken(order), r => r.Then == "start" && r.First == "neutral");

        order = GoodOrder;
        order.Remove("mirrors"); order.Insert(0, "mirrors");
        var broken = VehicleChecks.Broken(order).ToList();
        Assert.Single(broken);
        Assert.Equal(("seat", "mirrors"), (broken[0].First, broken[0].Then));
    }

    [Fact]
    public void Every_question_has_three_distinct_answers_and_an_explanation()
    {
        var ids = new HashSet<string>();
        foreach (var t in VehicleChecks.Stations.SelectMany(s => s.Tasks))
        {
            Assert.True(ids.Add(t.Id), $"duplicate id {t.Id}");
            Assert.Equal(3, t.Choices.Length);
            Assert.Equal(3, t.Choices.Distinct().Count());
            Assert.False(string.IsNullOrWhiteSpace(t.Explain));
            Assert.False(string.IsNullOrWhiteSpace(t.Picture));
        }
        Assert.Equal(17, VehicleChecks.TaskCount);
    }

    [Theory]
    [InlineData(0, 3)]
    [InlineData(1, 2)]
    [InlineData(3, 2)]
    [InlineData(4, 1)]
    public void Stars_follow_the_mistakes(int mistakes, int stars) => Assert.Equal(stars, VehicleChecks.Stars(mistakes));
}
