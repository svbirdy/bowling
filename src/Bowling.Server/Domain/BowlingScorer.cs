namespace Bowling.Server.Domain;

/// <summary>Ergebnis eines einzelnen Frames.</summary>
/// <param name="Number">Frame-Nummer (1–10).</param>
/// <param name="Rolls">Die in diesem Frame geworfenen Pins pro Wurf.</param>
/// <param name="FrameScore">Punkte dieses Frames inkl. Bonus, oder <c>null</c>, solange Bonuswürfe fehlen.</param>
/// <param name="CumulativeScore">Laufende Gesamtpunktzahl nach diesem Frame, oder <c>null</c>, solange noch offen.</param>
public sealed record FrameResult(
    int Number,
    IReadOnlyList<int> Rolls,
    int? FrameScore,
    int? CumulativeScore,
    bool IsStrike,
    bool IsSpare,
    bool IsComplete);

/// <summary>Auswertung eines kompletten (oder laufenden) Spiels.</summary>
public sealed record ScoreResult(
    IReadOnlyList<FrameResult> Frames,
    int Total,
    bool IsComplete,
    int Strikes,
    int Spares);

public sealed class InvalidRollsException(string message) : Exception(message);

/// <summary>
/// Wertet die Würfe eines Spielers nach den Standardregeln (10 Pins, 10 Frames) aus.
/// </summary>
public static class BowlingScorer
{
    public const int Pins = 10;
    public const int FrameCount = 10;

    /// <summary>Liefert eine Fehlermeldung, wenn die Würfe ungültig sind, sonst <c>null</c>.</summary>
    public static string? Validate(IReadOnlyList<int> rolls)
    {
        try
        {
            Score(rolls);
            return null;
        }
        catch (InvalidRollsException ex)
        {
            return ex.Message;
        }
    }

    public static ScoreResult Score(IReadOnlyList<int> rolls)
    {
        ArgumentNullException.ThrowIfNull(rolls);

        for (var i = 0; i < rolls.Count; i++)
        {
            if (rolls[i] is < 0 or > Pins)
            {
                throw new InvalidRollsException($"Wurf {i + 1}: {rolls[i]} ist kein gültiger Wert (0–{Pins}).");
            }
        }

        var frameStarts = new List<(int Start, int Length)>();
        var index = 0;

        // Frames 1–9
        for (var frame = 1; frame < FrameCount && index < rolls.Count; frame++)
        {
            var first = rolls[index];
            if (first == Pins)
            {
                frameStarts.Add((index, 1));
                index += 1;
                continue;
            }

            if (index + 1 < rolls.Count)
            {
                var second = rolls[index + 1];
                if (first + second > Pins)
                {
                    throw new InvalidRollsException(
                        $"Frame {frame}: {first} + {second} ergibt mehr als {Pins} Pins.");
                }

                frameStarts.Add((index, 2));
                index += 2;
            }
            else
            {
                frameStarts.Add((index, 1));
                index += 1;
            }
        }

        // Frame 10
        if (index < rolls.Count)
        {
            var tenth = rolls.Skip(index).ToList();
            ValidateTenthFrame(tenth);
            frameStarts.Add((index, tenth.Count));
            index += tenth.Count;
        }

        var frames = new List<FrameResult>(frameStarts.Count);
        int? running = 0;
        var total = 0;
        var strikes = 0;
        var spares = 0;

        for (var f = 0; f < frameStarts.Count; f++)
        {
            var (start, length) = frameStarts[f];
            var frameRolls = rolls.Skip(start).Take(length).ToArray();
            var number = f + 1;
            int? frameScore;
            bool isStrike, isSpare, isComplete;

            if (number < FrameCount)
            {
                isStrike = frameRolls[0] == Pins;
                isSpare = !isStrike && frameRolls.Length == 2 && frameRolls[0] + frameRolls[1] == Pins;
                isComplete = isStrike || frameRolls.Length == 2;
                var bonusRolls = isStrike ? 2 : isSpare ? 1 : 0;
                var next = start + length;

                frameScore = isComplete && next + bonusRolls <= rolls.Count
                    ? frameRolls.Sum() + rolls.Skip(next).Take(bonusRolls).Sum()
                    : null;

                if (isStrike) strikes++;
                if (isSpare) spares++;
            }
            else
            {
                (isComplete, var tenthStrikes, var tenthSpares) = AnalyseTenthFrame(frameRolls);
                isStrike = frameRolls[0] == Pins;
                isSpare = !isStrike && frameRolls.Length >= 2 && frameRolls[0] + frameRolls[1] == Pins;
                frameScore = isComplete ? frameRolls.Sum() : null;
                strikes += tenthStrikes;
                spares += tenthSpares;
            }

            if (frameScore is { } value)
            {
                total += value;
            }

            running = running is { } r && frameScore is { } s ? r + s : null;
            frames.Add(new FrameResult(number, frameRolls, frameScore, running, isStrike, isSpare, isComplete));
        }

        var gameComplete = frames.Count == FrameCount && frames[^1].IsComplete;
        return new ScoreResult(frames, total, gameComplete, strikes, spares);
    }

    /// <summary>
    /// Alle Strike-Chancen in Wurfreihenfolge, true = Strike. Eine Strike-Chance ist jeder Wurf auf ein volles
    /// Pin-Bild: der erste Wurf jedes Frames und im 10. Frame zusätzlich jeder Bonuswurf auf neu aufgestellte Pins
    /// (nach Strike, Strike/Strike oder Spare). Ein perfektes Spiel hat so 12 von 12 – das ist die übliche Zählweise
    /// für die Strike-Quote. Nach Strike + Restwurf ist der 3. Wurf ein Spare-Versuch, keine Strike-Chance.
    /// </summary>
    public static IEnumerable<bool> StrikeChances(IReadOnlyList<FrameResult> frames)
    {
        foreach (var frame in frames)
        {
            var r = frame.Rolls;
            if (r.Count == 0) yield break;
            yield return r[0] == Pins;
            if (frame.Number < FrameCount) continue;

            if (r.Count >= 2 && r[0] == Pins) yield return r[1] == Pins;
            var freshThird = r.Count >= 2 && ((r[0] == Pins && r[1] == Pins) || (r[0] < Pins && r[0] + r[1] == Pins));
            if (r.Count == 3 && freshThird) yield return r[2] == Pins;
        }
    }

    /// <summary>
    /// Alle Spare-Chancen in Wurfreihenfolge, true = abgeräumt. Eine Spare-Chance ist jeder Wurf auf Restpins:
    /// der zweite Wurf jedes Frames ohne Strike und im 10. Frame zusätzlich der 3. Wurf nach Strike + Restwurf
    /// (z. B. X 7 /). Der Bonuswurf nach einem Spare oder nach zwei Strikes ist keine Spare-Chance.
    /// </summary>
    public static IEnumerable<bool> SpareChances(IReadOnlyList<FrameResult> frames)
    {
        foreach (var frame in frames)
        {
            var r = frame.Rolls;
            if (r.Count < 2) continue; // Strike in Frame 1–9 oder noch nicht fertig geworfen
            if (r[0] < Pins) yield return r[0] + r[1] == Pins;
            else if (r.Count == 3 && r[1] < Pins) yield return r[1] + r[2] == Pins;
        }
    }

    private static void ValidateTenthFrame(IReadOnlyList<int> r)
    {
        if (r.Count > 3)
        {
            throw new InvalidRollsException("Frame 10: Es sind höchstens drei Würfe möglich – das Spiel ist bereits beendet.");
        }

        if (r.Count >= 2 && r[0] < Pins && r[0] + r[1] > Pins)
        {
            throw new InvalidRollsException($"Frame 10: {r[0]} + {r[1]} ergibt mehr als {Pins} Pins.");
        }

        if (r.Count == 3)
        {
            var hasBonus = r[0] == Pins || r[0] + r[1] == Pins;
            if (!hasBonus)
            {
                throw new InvalidRollsException("Frame 10: Ein dritter Wurf gibt es nur nach Strike oder Spare.");
            }

            // Nach Strike im 1. Wurf, aber ohne Strike im 2. Wurf stehen nur die Restpins.
            if (r[0] == Pins && r[1] < Pins && r[1] + r[2] > Pins)
            {
                throw new InvalidRollsException($"Frame 10: {r[1]} + {r[2]} ergibt mehr als {Pins} Pins.");
            }
        }
    }

    private static (bool Complete, int Strikes, int Spares) AnalyseTenthFrame(IReadOnlyList<int> r)
    {
        var strikes = 0;
        var spares = 0;

        if (r[0] == Pins) strikes++;

        if (r.Count >= 2)
        {
            if (r[0] == Pins && r[1] == Pins) strikes++;
            else if (r[0] < Pins && r[0] + r[1] == Pins) spares++;
        }

        if (r.Count == 3)
        {
            var thirdIsFresh = (r[0] == Pins && r[1] == Pins) || (r[0] < Pins && r[0] + r[1] == Pins);
            if (r[2] == Pins && thirdIsFresh) strikes++;
            else if (r[0] == Pins && r[1] < Pins && r[1] + r[2] == Pins) spares++;
        }

        var needsThird = r.Count >= 2 && (r[0] == Pins || r[0] + r[1] == Pins);
        var complete = r.Count == 3 || (r.Count == 2 && !needsThird);
        return (complete, strikes, spares);
    }
}
