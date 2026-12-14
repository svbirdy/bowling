using Bowling.Server.Domain;

namespace Bowling.Server.Tests;

public class FrameStatisticsTests
{
    // X | 9/ | 7 2 | sechsmal 0 0 | X X X  → 20, 17, 9, 0×6, 30 = 76
    private static readonly int[] MixedGame = [10, 9, 1, 7, 2, .. Enumerable.Repeat(0, 12), 10, 10, 10];

    [Fact]
    public void Counts_outcome_score_and_first_ball_per_frame()
    {
        var stats = new FrameStatistics();
        Assert.True(stats.Add(MixedGame));

        Assert.Equal(1, stats.Games);
        Assert.Equal([20, 17, 9, 0, 0, 0, 0, 0, 0, 30], stats.Frames.Select(f => f.ScoreSum));
        Assert.Equal(76, stats.Frames.Sum(f => f.ScoreSum));

        Assert.Equal(new FrameTotals(1, 20, 1, 0, 0), stats.Frames[0]);
        Assert.Equal(new FrameTotals(2, 17, 0, 1, 0), stats.Frames[1]);
        Assert.Equal(new FrameTotals(3, 9, 0, 0, 1), stats.Frames[2]);
        // Im 10. Frame zählt nur der Frame selbst als Strike, nicht die Bonuswürfe.
        Assert.Equal(new FrameTotals(10, 30, 1, 0, 0), stats.Frames[9]);

        Assert.Equal([6, 0, 0, 0, 0, 0, 0, 1, 0, 1, 2], stats.FirstBallCounts);
    }

    [Fact]
    public void Tenth_frame_spare_counts_as_spare()
    {
        var stats = new FrameStatistics();
        stats.Add([.. Enumerable.Repeat(0, 18), 6, 4, 10]);

        Assert.Equal(new FrameTotals(10, 20, 0, 1, 0), stats.Frames[9]);
        Assert.Equal(1, stats.FirstBallCounts[6]);
    }

    [Fact]
    public void Incomplete_games_are_ignored()
    {
        var stats = new FrameStatistics();
        Assert.False(stats.Add([10, 10, 3]));

        Assert.Equal(0, stats.Games);
        Assert.All(stats.Frames, f => Assert.Equal(0, f.Strikes + f.Spares + f.Open));
        Assert.All(stats.FirstBallCounts, c => Assert.Equal(0, c));
    }

    [Fact]
    public void Sums_accumulate_over_games()
    {
        var stats = new FrameStatistics();
        stats.Add(MixedGame);
        stats.Add(Enumerable.Repeat(10, 12).ToArray());

        Assert.Equal(2, stats.Games);
        Assert.Equal(new FrameTotals(1, 50, 2, 0, 0), stats.Frames[0]);
        Assert.Equal(new FrameTotals(3, 39, 1, 0, 1), stats.Frames[2]);
        Assert.Equal(10 + 2, stats.FirstBallCounts[10]);
    }
}
