using Bowling.Server.Domain;
using Microsoft.EntityFrameworkCore;

namespace Bowling.Server.Data;

/// <summary>Einstellungen für die Demodaten.</summary>
/// <param name="Seed">Startwert des Zufallsgenerators: gleicher Wert (und gleiches Enddatum) ergibt dieselben Daten.</param>
/// <param name="Weeks">Anzahl Wochen mit Spielabenden, rückwärts ab <paramref name="EndDate"/>.</param>
/// <param name="EndDate">Datum des letzten Spielabends; ohne Angabe heute.</param>
public sealed record DemoDataOptions(int Seed = 4711, int Weeks = 26, DateOnly? EndDate = null);

/// <summary>Was beim Anlegen der Demodaten entstanden ist.</summary>
public sealed record DemoDataResult(int Teams, int Players, int Games, int Entries);

/// <summary>
/// Füllt eine leere Datenbank mit realistischen Testdaten: Teams, Spieler mit unterschiedlicher Spielstärke und
/// wöchentliche Spielabende. Die Würfe werden einzeln nach den Bowling-Regeln erzeugt und mit
/// <see cref="BowlingScorer"/> ausgewertet. Laufende Spiele: am letzten Abend zwei zugleich (zwei Bahnen), dazu ein
/// vergessenes Spiel <see cref="ForgottenWeeksAgo"/> Wochen zuvor (bei genügend Wochen).
/// </summary>
public static class DemoDataSeeder
{
    /// <summary>Konfigurationsschlüssel, der das Anlegen beim Start auslöst.</summary>
    public const string ConfigKey = "Database:SeedDemoData";

    /// <param name="Skill">Grundstärke 0–1 (≈ 80 bis 190 Punkte).</param>
    /// <param name="Trend">Veränderung der Stärke über den gesamten Zeitraum (positiv = wird besser).</param>
    /// <param name="Consistency">0–1; niedrig = stark schwankende Ergebnisse.</param>
    /// <param name="Attendance">Wahrscheinlichkeit, an einem Spielabend dabei zu sein.</param>
    private sealed record Profile(string Name, string? Team, double Skill, double Trend, double Consistency, double Attendance);

    /// <summary>
    /// So viele Wochen vor dem letzten Abend wurde ein Spiel nie beendet: mehr als <see cref="Endpoints.GameEndpoints.DefaultPageDays"/>
    /// Spieltage zurück, also nicht auf der ersten Seite der Spieleliste.
    /// </summary>
    public const int ForgottenWeeksAgo = 15;

    private static readonly string[] TeamNames = ["Strike Force", "Pin Pirates", "Die Kegelrobben"];

    private static readonly Profile[] Profiles =
    [
        new("Anna", "Strike Force", 0.80, 0.05, 0.85, 0.90),
        new("Jonas", "Strike Force", 0.55, 0.15, 0.50, 0.75),
        new("Mia", "Strike Force", 0.40, 0.25, 0.60, 0.70),
        new("Bernd", "Pin Pirates", 0.65, -0.05, 0.80, 0.85),
        new("Carla", "Pin Pirates", 0.70, 0.00, 0.15, 0.80),
        new("Tim", "Pin Pirates", 0.30, 0.20, 0.50, 0.65),
        new("Dieter", "Die Kegelrobben", 0.50, 0.00, 0.95, 0.95),
        new("Emil", "Die Kegelrobben", 0.35, 0.10, 0.20, 0.70),
        new("Frieda", "Die Kegelrobben", 0.60, 0.10, 0.60, 0.60),
        new("Gast Paul", null, 0.25, 0.00, 0.30, 0.25),
        new("Lena", null, 0.45, 0.30, 0.50, 0.40),
    ];

    private static readonly string[] Locations = ["Bowlingcenter Nord", "Bowlingcenter Nord", "Strike Arena", "Bowling am Hafen"];

    private static readonly string[] Notes =
    [
        "Bahn 3 zog stark nach links.",
        "Geburtstagsrunde – danach Pizza.",
        "Neue Kugeln ausprobiert.",
        "Ölbild am Anfang sehr frisch.",
        "Turnier-Vorbereitung.",
    ];

    /// <summary>True, wenn weder Spieler, Teams noch Spiele vorhanden sind.</summary>
    public static async Task<bool> IsEmptyAsync(BowlingDbContext db, CancellationToken ct = default) =>
        !await db.Players.AnyAsync(ct) && !await db.Teams.AnyAsync(ct) && !await db.Games.AnyAsync(ct);

    /// <summary>
    /// Legt die Demodaten an, aber nur in einer leeren Datenbank. Gibt <c>null</c> zurück, wenn bereits Daten vorhanden sind.
    /// </summary>
    public static async Task<DemoDataResult?> SeedAsync(BowlingDbContext db, DemoDataOptions? options = null, CancellationToken ct = default)
    {
        options ??= new DemoDataOptions();
        if (options.Weeks < 1) throw new ArgumentOutOfRangeException(nameof(options), "Es muss mindestens eine Woche sein.");
        if (!await IsEmptyAsync(db, ct)) return null;

        var random = new Random(options.Seed);
        var endDate = options.EndDate ?? DateOnly.FromDateTime(DateTime.Today);

        var teams = TeamNames.ToDictionary(name => name, name => new Team { Name = name });
        var players = Profiles.Select(p => (Profile: p, Player: new Player { Name = p.Name, Team = p.Team is null ? null : teams[p.Team] })).ToList();
        db.Teams.AddRange(teams.Values);
        db.Players.AddRange(players.Select(p => p.Player));

        // Ein Abend, an dem das letzte Spiel nie beendet wurde: weiter zurück, als die erste Seite der Spieleliste reicht.
        var forgottenWeek = options.Weeks - 1 - ForgottenWeeksAgo;

        var games = new List<Game>();
        for (var week = 0; week < options.Weeks; week++)
        {
            var playedOn = endDate.AddDays(-7 * (options.Weeks - 1 - week));
            var isLastEvening = week == options.Weeks - 1;

            // Gelegentlich fällt ein Abend aus (Urlaub, Feiertag) – nie der letzte und nie der mit dem vergessenen Spiel.
            if (!isLastEvening && week != forgottenWeek && random.NextDouble() < 0.1) continue;

            var present = players.Where(p => random.NextDouble() < p.Profile.Attendance).ToList();
            if (present.Count < 2)
            {
                present = [.. players.OrderBy(_ => random.Next()).Take(3)];
            }

            var progress = options.Weeks == 1 ? 1 : (double)week / (options.Weeks - 1);
            var location = Locations[random.Next(Locations.Length)];
            var rounds = random.Next(1, 4); // ein bis drei Spiele pro Abend

            for (var round = 0; round < rounds; round++)
            {
                // Wer müde wird, spielt nicht jede Runde mit.
                var lineup = round == 0 ? present : [.. present.Where(_ => random.NextDouble() < 0.85)];
                if (lineup.Count == 0) lineup = present;

                var isLastRound = round == rounds - 1;
                var isRunning = isLastRound && (isLastEvening || week == forgottenWeek);

                // Am letzten Abend läuft die letzte Runde auf zwei Bahnen zugleich: zwei laufende Spiele am selben Tag.
                List<List<(Profile Profile, Player Player)>> lanes = isLastEvening && isLastRound
                    ? [lineup[..((lineup.Count + 1) / 2)], lineup[((lineup.Count + 1) / 2)..]]
                    : [lineup];

                foreach (var lane in lanes.Where(l => l.Count > 0))
                {
                    var game = new Game
                    {
                        PlayedOn = playedOn,
                        Location = location,
                        Notes = round == 0 && random.NextDouble() < 0.15 ? Notes[random.Next(Notes.Length)] : null,
                        CreatedAtUtc = playedOn.ToDateTime(new TimeOnly(19, 0)).AddMinutes(round * 45).ToUniversalTime(),
                    };
                    game.UpdatedAtUtc = game.CreatedAtUtc;

                    for (var position = 0; position < lane.Count; position++)
                    {
                        var (profile, player) = lane[position];
                        var rolls = GenerateRolls(random, profile, progress);
                        if (isRunning)
                        {
                            // Laufendes Spiel: nach einigen Frames abbrechen, damit es als „läuft“ erscheint.
                            rolls = CutAfterFrames(rolls, random.Next(4, 8));
                        }

                        var score = BowlingScorer.Score(rolls);
                        game.Entries.Add(new GameEntry
                        {
                            Player = player,
                            Position = position,
                            Rolls = rolls,
                            Score = score.Total,
                            IsComplete = score.IsComplete,
                            Strikes = score.Strikes,
                            Spares = score.Spares,
                        });
                    }

                    games.Add(game);
                }
            }
        }

        db.Games.AddRange(games);
        await db.SaveChangesAsync(ct);

        return new DemoDataResult(teams.Count, players.Count, games.Count, games.Sum(g => g.Entries.Count));
    }

    /// <summary>Erzeugt ein vollständiges, regelkonformes Spiel für den Spieler in seiner aktuellen Form.</summary>
    private static List<int> GenerateRolls(Random random, Profile profile, double progress)
    {
        // Tagesform: Grundstärke + Trend über die Zeit + Schwankung je nach Konstanz.
        // Unkonstante Spieler haben gute und schlechte Tage: die Tagesform streut mit fallender Konstanz stark zu.
        var spread = 0.01 + Math.Pow(1 - profile.Consistency, 1.3) * 0.6;
        var skill = Math.Clamp(profile.Skill + profile.Trend * progress + NextGaussian(random) * spread, 0, 1);

        var rolls = new List<int>(21);
        for (var frame = 1; frame <= BowlingScorer.FrameCount; frame++)
        {
            var first = FirstBall(random, skill, profile.Consistency);
            rolls.Add(first);

            if (frame < BowlingScorer.FrameCount)
            {
                if (first < BowlingScorer.Pins) rolls.Add(SecondBall(random, skill, BowlingScorer.Pins - first));
                continue;
            }

            // 10. Frame: nach Strike oder Spare gibt es einen dritten Wurf.
            if (first == BowlingScorer.Pins)
            {
                var second = FirstBall(random, skill, profile.Consistency);
                rolls.Add(second);
                rolls.Add(second == BowlingScorer.Pins ? FirstBall(random, skill, profile.Consistency) : SecondBall(random, skill, BowlingScorer.Pins - second));
            }
            else
            {
                var second = SecondBall(random, skill, BowlingScorer.Pins - first);
                rolls.Add(second);
                if (first + second == BowlingScorer.Pins) rolls.Add(FirstBall(random, skill, profile.Consistency));
            }
        }

        return rolls;
    }

    private static int FirstBall(Random random, double skill, double consistency)
    {
        var strikeChance = 0.02 + 0.30 * skill;
        if (random.NextDouble() < strikeChance) return BowlingScorer.Pins;

        var mean = 4.8 + 3.0 * skill;
        // Konstante Spieler treffen ihre Linie zuverlässiger: weniger Streuung im ersten Wurf.
        var deviation = 0.6 + (1 - consistency) * 2.2;
        return (int)Math.Clamp(Math.Round(mean + NextGaussian(random) * deviation), 0, BowlingScorer.Pins - 1);
    }

    private static int SecondBall(Random random, double skill, int standing)
    {
        // Wenige Restpins sind leichter abzuräumen als viele (Splits, große Lücken).
        var difficulty = standing switch { <= 2 => 1.15, <= 4 => 0.9, <= 6 => 0.6, _ => 0.4 };
        var spareChance = Math.Clamp((0.12 + 0.6 * skill) * difficulty, 0, 0.95);
        if (random.NextDouble() < spareChance) return standing;

        // Kein Spare: meist fallen trotzdem ein paar Pins, gelegentlich keiner.
        return random.NextDouble() < 0.12 ? 0 : random.Next((standing + 1) / 2, standing);
    }

    /// <summary>Kürzt die Würfe auf die ersten <paramref name="frames"/> Frames (nur Frames 1–9 zulässig).</summary>
    private static List<int> CutAfterFrames(List<int> rolls, int frames)
    {
        var index = 0;
        for (var frame = 0; frame < frames && index < rolls.Count; frame++)
        {
            index += rolls[index] == BowlingScorer.Pins ? 1 : 2;
        }

        return rolls.Take(index).ToList();
    }

    /// <summary>Standardnormalverteilte Zufallszahl (Box-Muller).</summary>
    private static double NextGaussian(Random random) =>
        Math.Sqrt(-2 * Math.Log(1 - random.NextDouble())) * Math.Cos(2 * Math.PI * random.NextDouble());
}
