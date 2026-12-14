using Bowling.Server.Domain;

namespace Bowling.Server.Tests;

/// <summary>
/// Strike- und Spare-Chancen nach der üblichen (offiziellen) Zählweise: Strike-Chance = Wurf auf volles Pin-Bild,
/// inkl. Bonuswürfe im 10. Frame; Spare-Chance = Wurf auf Restpins, inkl. 3. Wurf nach Strike + Restwurf.
/// </summary>
public class ChancesTests
{
    private static int[] Open(int frames) => [.. Enumerable.Repeat(new[] { 3, 4 }, frames).SelectMany(f => f)];

    private static (int Chances, int Hits) Strikes(int[] rolls)
    {
        var chances = BowlingScorer.StrikeChances(BowlingScorer.Score(rolls).Frames).ToList();
        return (chances.Count, chances.Count(c => c));
    }

    private static (int Chances, int Hits) Spares(int[] rolls)
    {
        var chances = BowlingScorer.SpareChances(BowlingScorer.Score(rolls).Frames).ToList();
        return (chances.Count, chances.Count(c => c));
    }

    [Fact]
    public void Perfect_game_is_twelve_of_twelve_strikes()
    {
        int[] perfect = [.. Enumerable.Repeat(10, 12)];
        Assert.Equal((12, 12), Strikes(perfect));
        Assert.Equal((0, 0), Spares(perfect));
    }

    [Fact]
    public void Open_game_has_ten_strike_and_ten_spare_chances()
    {
        Assert.Equal((10, 0), Strikes(Open(10)));
        Assert.Equal((10, 0), Spares(Open(10)));
    }

    [Theory]
    [InlineData(new[] { 10, 7, 2 }, 11, 1)] // 2. Wurf auf neue Pins ist eine Chance, 3. Wurf auf Restpins nicht
    [InlineData(new[] { 10, 10, 7 }, 12, 2)]
    [InlineData(new[] { 6, 4, 10 }, 11, 1)] // Bonuswurf nach Spare
    [InlineData(new[] { 10, 0, 10 }, 11, 1)] // 10 Pins nach Strike + Fehlwurf ist ein Spare
    [InlineData(new[] { 6, 3 }, 10, 0)]
    public void Tenth_frame_bonus_balls_on_a_full_rack_are_strike_chances(int[] tenth, int chances, int strikes)
    {
        Assert.Equal((chances, strikes), Strikes([.. Open(9), .. tenth]));
    }

    [Theory]
    [InlineData(new[] { 10, 7, 3 }, 10, 1)] // X 7 / → Spare-Chance im 3. Wurf
    [InlineData(new[] { 10, 7, 2 }, 10, 0)]
    [InlineData(new[] { 10, 10, 7 }, 9, 0)] // Bonuswurf nach zwei Strikes: keine Spare-Chance
    [InlineData(new[] { 6, 4, 5 }, 10, 1)] // Bonuswurf nach Spare: keine weitere Spare-Chance
    [InlineData(new[] { 6, 3 }, 10, 0)]
    public void Tenth_frame_spare_chances(int[] tenth, int chances, int spares)
    {
        Assert.Equal((chances, spares), Spares([.. Open(9), .. tenth]));
    }

    [Theory]
    [InlineData(new[] { 10, 9, 1, 7, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10, 10, 10 })]
    [InlineData(new[] { 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 10, 7, 3 })]
    [InlineData(new[] { 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 0, 10 })]
    public void Hits_match_strikes_and_spares_of_the_score(int[] rolls)
    {
        var score = BowlingScorer.Score(rolls);
        Assert.Equal(score.Strikes, Strikes(rolls).Hits);
        Assert.Equal(score.Spares, Spares(rolls).Hits);
    }
}
