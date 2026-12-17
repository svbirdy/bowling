namespace Bowling.Server.Domain;

/// <summary>Summen für eine Frame-Nummer (1–10) über mehrere Spiele.</summary>
/// <param name="Number">Frame-Nummer 1–10.</param>
/// <param name="ScoreSum">Summe der Frame-Punkte inkl. Bonus.</param>
/// <param name="Strikes">Frames, die mit einem Strike begonnen wurden.</param>
/// <param name="Spares">Frames, in denen mit dem zweiten Wurf abgeräumt wurde.</param>
/// <param name="Open">Frames, in denen nach zwei Würfen Pins stehen blieben.</param>
public sealed record FrameTotals(int Number, int ScoreSum, int Strikes, int Spares, int Open);

/// <summary>
/// Sammelt Auswertungen auf Frame-Ebene über abgeschlossene Spiele.
/// Die Werte je Frame (Strike/Spare/offen, erster Wurf) zählen im 10. Frame nur die ersten beiden Würfe wie in den
/// Frames 1–9. Für Strike- und Spare-Quote zählen dagegen wie üblich alle Würfe des 10. Frames
/// (<see cref="StrikeChances"/>, <see cref="SpareChances"/>).
/// </summary>
public sealed class FrameStatistics
{
    private readonly int[] _scoreSum = new int[BowlingScorer.FrameCount];
    private readonly int[] _strikes = new int[BowlingScorer.FrameCount];
    private readonly int[] _spares = new int[BowlingScorer.FrameCount];
    private readonly int[] _open = new int[BowlingScorer.FrameCount];
    private readonly int[] _firstBall = new int[BowlingScorer.Pins + 1];

    public int Games { get; private set; }

    /// <summary>Alle Strikes inkl. Bonuswürfe im 10. Frame (höchstens 12 je Spiel).</summary>
    public int Strikes { get; private set; }

    /// <summary>Würfe auf ein volles Pin-Bild inkl. Bonuswürfe im 10. Frame (10 bis 12 je Spiel).</summary>
    public int StrikeChances { get; private set; }

    /// <summary>Alle Spares inkl. 10. Frame (auch X 7 /).</summary>
    public int Spares { get; private set; }

    /// <summary>Würfe auf Restpins inkl. 3. Wurf im 10. Frame nach Strike + Restwurf.</summary>
    public int SpareChances { get; private set; }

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

        foreach (var strike in BowlingScorer.StrikeChances(result.Frames))
        {
            StrikeChances++;
            if (strike) Strikes++;
        }

        foreach (var spare in BowlingScorer.SpareChances(result.Frames))
        {
            SpareChances++;
            if (spare) Spares++;
        }

        return true;
    }
}
