using Bowling.Server.Domain;

namespace Bowling.Server.Tests;

public class BowlingScorerTests
{
    private static int[] Repeat(int pins, int count) => Enumerable.Repeat(pins, count).ToArray();

    [Fact]
    public void GutterGame_ScoresZero()
    {
        var result = BowlingScorer.Score(Repeat(0, 20));
        Assert.Equal(0, result.Total);
        Assert.True(result.IsComplete);
    }

    [Fact]
    public void AllOnes_Scores20()
    {
        var result = BowlingScorer.Score(Repeat(1, 20));
        Assert.Equal(20, result.Total);
        Assert.True(result.IsComplete);
    }

    [Fact]
    public void PerfectGame_Scores300()
    {
        var result = BowlingScorer.Score(Repeat(10, 12));
        Assert.Equal(300, result.Total);
        Assert.True(result.IsComplete);
        Assert.Equal(12, result.Strikes);
        Assert.Equal(300, result.Frames[^1].CumulativeScore);
    }

    [Fact]
    public void AllSpares_Scores150()
    {
        var result = BowlingScorer.Score(Repeat(5, 21));
        Assert.Equal(150, result.Total);
        Assert.Equal(10, result.Spares);
        Assert.True(result.IsComplete);
    }

    [Fact]
    public void Spare_AddsNextRollAsBonus()
    {
        var result = BowlingScorer.Score([5, 5, 3, 0, .. Repeat(0, 16)]);
        Assert.Equal(16, result.Total);
        Assert.Equal(13, result.Frames[0].FrameScore);
    }

    [Fact]
    public void Strike_AddsNextTwoRollsAsBonus()
    {
        var result = BowlingScorer.Score([10, 3, 4, .. Repeat(0, 16)]);
        Assert.Equal(24, result.Total);
        Assert.Equal(17, result.Frames[0].FrameScore);
    }

    [Fact]
    public void KnownGame_Scores133()
    {
        int[] rolls = [1, 4, 4, 5, 6, 4, 5, 5, 10, 0, 1, 7, 3, 6, 4, 10, 2, 8, 6];
        var result = BowlingScorer.Score(rolls);
        Assert.Equal(133, result.Total);
        Assert.True(result.IsComplete);
        Assert.Equal([5, 14, 29, 49, 60, 61, 77, 97, 117, 133], result.Frames.Select(f => f.CumulativeScore!.Value));
    }

    [Fact]
    public void IncompleteStrike_HasNoFrameScoreYet()
    {
        var result = BowlingScorer.Score([10, 3]);
        Assert.Null(result.Frames[0].FrameScore);
        Assert.Null(result.Frames[1].CumulativeScore);
        Assert.False(result.IsComplete);
    }

    [Fact]
    public void TenthFrame_OpenFrame_EndsAfterTwoRolls()
    {
        var result = BowlingScorer.Score([.. Repeat(0, 18), 3, 4]);
        Assert.True(result.IsComplete);
        Assert.Equal(7, result.Total);
    }

    [Fact]
    public void TenthFrame_StrikeThenSpare_IsValid()
    {
        var result = BowlingScorer.Score([.. Repeat(0, 18), 10, 7, 3]);
        Assert.True(result.IsComplete);
        Assert.Equal(20, result.Total);
        Assert.Equal(1, result.Strikes);
        Assert.Equal(1, result.Spares);
    }

    [Theory]
    [InlineData(new[] { 11 })]
    [InlineData(new[] { -1 })]
    [InlineData(new[] { 6, 5 })]
    public void InvalidRolls_AreRejected(int[] rolls)
    {
        Assert.Throws<InvalidRollsException>(() => BowlingScorer.Score(rolls));
    }

    [Fact]
    public void TooManyRolls_AreRejected()
    {
        Assert.NotNull(BowlingScorer.Validate([.. Repeat(0, 20), 5]));
        Assert.NotNull(BowlingScorer.Validate([.. Repeat(10, 13)]));
    }

    [Fact]
    public void TenthFrame_StrikeThenTooManyPins_IsRejected()
    {
        Assert.NotNull(BowlingScorer.Validate([.. Repeat(0, 18), 10, 7, 5]));
    }

    [Fact]
    public void TenthFrame_DoubleStrikeAllowsFullRack()
    {
        Assert.Null(BowlingScorer.Validate([.. Repeat(0, 18), 10, 10, 9]));
    }
}
