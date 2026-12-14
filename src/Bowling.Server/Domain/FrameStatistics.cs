namespace Bowling.Server.Domain;

/// <summary>Summen für eine Frame-Nummer (1–10) über mehrere Spiele.</summary>
/// <param name="ScoreSum">Summe der Frame-Punkte inkl. Bonus.</param>
/// <param name="Strikes">Frames, die mit einem Strike begonnen wurden.</param>
/// <param name="Spares">Frames, in denen mit dem zweiten Wurf abgeräumt wurde.</param>
/// <param name="Open">Frames, in denen nach zwei Würfen Pins stehen blieben.</param>
public sealed record FrameTotals(int Number, int ScoreSum, int Strikes, int Spares, int Open);

/// <summary>
/// Sammelt Auswertungen auf Frame-Ebene über abgeschlossene Spiele.
/// Im 10. Frame zählen nur die ersten beiden Würfe (wie in den Frames 1–9), Bonuswürfe nicht.
/// </summary>
public sealed class FrameStatistics
{
    private readonly int[] _scoreSum = new int[BowlingScorer.FrameCount];
    private readonly int[] _strikes = new int[BowlingScorer.FrameCount];
    private readonly int[] _spares = new int[BowlingScorer.FrameCount];
    private readonly int[] _open = new int[BowlingScorer.FrameCount];
    private readonly int[] _firstBall = new int[BowlingScorer.Pins + 1];

    public int Games { get; private set; }

    /// <summary>Häufigkeit des ersten Wurfs je Frame, Index = umgeworfene Pins (0–10).</summary>
    public IReadOnlyList<int> FirstBallCounts => _firstBall;

    public IReadOnlyList<FrameTotals> Frames =>
        [.. Enumerable.Range(0, BowlingScorer.FrameCount).Select(i => new FrameTotals(i + 1, _scoreSum[i], _strikes[i], _spares[i], _open[i]))];

    /// <summary>Nimmt ein Spiel auf. Unvollständige Spiele werden ignoriert; gibt zurück, ob es gezählt wurde.</summary>
    public bool Add(IReadOnlyList<int> rolls)
    {
        var result = BowlingScorer.Score(rolls);
        if (!result.IsComplete) return false;

        Games++;
        foreach (var frame in result.Frames)
        {
            var i = frame.Number - 1;
            _scoreSum[i] += frame.FrameScore ?? 0;
            _firstBall[frame.Rolls[0]]++;

            if (frame.IsStrike) _strikes[i]++;
            else if (frame.IsSpare) _spares[i]++;
            else _open[i]++;
        }

        return true;
    }
}
