namespace Bowling.Server.Domain;

/// <summary>Besonderheiten eines einzelnen, abgeschlossenen Spiels.</summary>
/// <param name="LongestStrikeStreak">Meiste Strikes in Folge (ein perfektes Spiel hat 12).</param>
/// <param name="Turkeys">Anzahl Folgen mit mindestens drei Strikes hintereinander.</param>
/// <param name="IsClean">Kein offener Frame: jeder Frame ist Strike oder Spare.</param>
public sealed record GameHighlights(int LongestStrikeStreak, int Turkeys, bool IsClean)
{
    public static GameHighlights Analyze(IReadOnlyList<int> rolls)
    {
        var result = BowlingScorer.Score(rolls);

        var chances = BowlingScorer.StrikeChances(result.Frames);

        int longest = 0, run = 0, turkeys = 0;
        foreach (var strike in chances.Append(false))
        {
            if (strike)
            {
                run++;
                longest = Math.Max(longest, run);
                continue;
            }

            if (run >= 3) turkeys++;
            run = 0;
        }

        var isClean = result.IsComplete && result.Frames.All(f => f.IsStrike || f.IsSpare);
        return new GameHighlights(longest, turkeys, isClean);
    }
}

/// <summary>Ein abgeschlossenes Spiel eines Spielers als Eingabe für das <see cref="RecordBook"/>.</summary>
public sealed record RecordInput(int GameId, DateOnly PlayedOn, int PlayerId, string PlayerName, IReadOnlyList<int> Rolls, int Score, int Strikes, int Spares);

/// <summary>Ein Eintrag in einer Bestenliste.</summary>
public sealed record RecordEntry(int PlayerId, string PlayerName, int GameId, DateOnly PlayedOn, double Value);

/// <summary>Bestenliste einer Kategorie: je Spieler sein bester Wert, die besten zuerst.</summary>
public sealed record RecordCategory(string Key, string Title, string Description, string Unit, IReadOnlyList<RecordEntry> Top);

public sealed record MilestoneDefinition(string Key, string Title, string Description);

/// <summary>Ein erreichter Meilenstein in einem bestimmten Spiel.</summary>
public sealed record MilestoneEvent(string Key, string Title, int PlayerId, string PlayerName, int GameId, DateOnly PlayedOn, int Score, string Detail);

/// <summary>Stand eines Meilensteins für einen Spieler: wann zuerst erreicht und wie oft insgesamt.</summary>
public sealed record PlayerMilestone(string Key, DateOnly FirstOn, int FirstGameId, int Count);

public sealed record PlayerMilestones(int PlayerId, string PlayerName, int Games, IReadOnlyList<PlayerMilestone> Milestones);

public sealed record RecordBookResult(
    IReadOnlyList<RecordCategory> Categories,
    IReadOnlyList<MilestoneDefinition> Definitions,
    IReadOnlyList<PlayerMilestones> Players,
    IReadOnlyList<MilestoneEvent> Events);

/// <summary>
/// Rekorde und Meilensteine über alle abgeschlossenen Spiele. Bestenlisten führen je Spieler nur seinen besten Wert;
/// bei Gleichstand zählt, wer ihn zuerst erreicht hat.
/// </summary>
public static class RecordBook
{
    public const int TopCount = 5;

    /// <summary>Ab so vielen Spielen zählt ein neues Bestergebnis als „persönliche Bestleistung“.</summary>
    public const int PersonalBestMinGames = 3;

    /// <summary>
    /// Spiele einer Serie. Wie im Ligabetrieb üblich ist eine Serie die Summe von drei Spielen eines Abends; gezählt
    /// werden die ersten drei Spiele des Spielers an diesem Abend (weitere Spiele an dem Abend zählen nicht).
    /// </summary>
    public const int SeriesGames = 3;

    public static readonly IReadOnlyList<MilestoneDefinition> Definitions =
    [
        new("personal-best", "Persönliche Bestleistung", $"Neues bestes Spiel (ab dem {PersonalBestMinGames + 1}. Spiel)"),
        new("score-150", "150er", "Ein Spiel mit mindestens 150 Punkten"),
        new("score-200", "200er-Club", "Ein Spiel mit mindestens 200 Punkten"),
        new("score-250", "250er", "Ein Spiel mit mindestens 250 Punkten"),
        new("series-450", "450er-Serie", $"Eine Serie ({SeriesGames} Spiele an einem Abend) mit mindestens 450 Punkten"),
        new("series-600", "600er-Serie", $"Eine Serie ({SeriesGames} Spiele an einem Abend) mit mindestens 600 Punkten"),
        new("turkey", "Turkey", "Drei Strikes in Folge"),
        new("clean", "Sauberes Spiel", "Kein offener Frame – jeder Frame Strike oder Spare"),
        new("games-25", "25 Spiele", "25 abgeschlossene Spiele"),
        new("games-50", "50 Spiele", "50 abgeschlossene Spiele"),
        new("games-100", "100 Spiele", "100 abgeschlossene Spiele"),
    ];

    private static readonly Dictionary<string, string> Titles = Definitions.ToDictionary(d => d.Key, d => d.Title);

    /// <param name="input">Alle abgeschlossenen Spiele (die ganze Geschichte, damit „erstmals erreicht“ stimmt).</param>
    /// <param name="from">Beginn des Zeitraums für Bestenlisten und Meilenstein-Ereignisse (optional).</param>
    /// <param name="to">Ende des Zeitraums (optional). Die Übersicht je Spieler gilt immer für die ganze Geschichte.</param>
    public static RecordBookResult Build(IEnumerable<RecordInput> input, DateOnly? from = null, DateOnly? to = null)
    {
        bool InRange(DateOnly d) => (from is null || d >= from) && (to is null || d <= to);

        var games = input
            .OrderBy(e => e.PlayedOn).ThenBy(e => e.GameId).ThenBy(e => e.PlayerId)
            .Select(e => (Input: e, Highlights: GameHighlights.Analyze(e.Rolls)))
            .ToList();

        var inRange = games.Where(g => InRange(g.Input.PlayedOn)).ToList();

        // Serien (erste drei Spiele eines Spielers an einem Abend), gemerkt am Spiel, das die Serie abschließt.
        var series = Series(games.Select(g => g.Input));
        var seriesByGame = series.ToDictionary(s => (s.Last.GameId, s.Last.PlayerId), s => s.Total);

        var categories = new List<RecordCategory>
        {
            Top("best-game", "Höchstes Spiel", "Beste Punktzahl in einem Spiel", "Punkte", inRange.Select(g => Entry(g.Input, g.Input.Score))),
            Top("most-strikes", "Meiste Strikes", "Strikes in einem Spiel (inkl. 10. Frame)", "Strikes", inRange.Select(g => Entry(g.Input, g.Input.Strikes))),
            Top(
                "best-series",
                "Beste Serie",
                $"Summe der ersten {SeriesGames} Spiele an einem Abend",
                "Punkte",
                series.Where(s => InRange(s.Last.PlayedOn)).Select(s => Entry(s.Last, s.Total))),
            Top("strike-streak", "Längste Strike-Folge","Strikes direkt hintereinander in einem Spiel", "in Folge", inRange.Select(g => Entry(g.Input, g.Highlights.LongestStrikeStreak))),
            Top("most-spares", "Meiste Spares", "Spares in einem Spiel", "Spares", inRange.Select(g => Entry(g.Input, g.Input.Spares))),
            Top(
                "best-evening",
                "Bester Abend",
                "Höchster Schnitt an einem Abend (mind. 2 Spiele)",
                "Schnitt",
                inRange
                    .GroupBy(g => (g.Input.PlayerId, g.Input.PlayedOn))
                    .Where(day => day.Count() >= 2)
                    .Select(day =>
                    {
                        var best = day.MaxBy(g => g.Input.Score).Input;
                        return Entry(best, Math.Round(day.Average(g => g.Input.Score), 1));
                    })),
        };

        // Meilensteine in zeitlicher Reihenfolge je Spieler.
        var events = new List<MilestoneEvent>();
        foreach (var player in games.GroupBy(g => g.Input.PlayerId))
        {
            int? best = null;
            var count = 0;
            var once = new HashSet<string>();

            foreach (var (e, h) in player)
            {
                count++;
                void Add(string key, string detail) => events.Add(new MilestoneEvent(key, Titles[key], e.PlayerId, e.PlayerName, e.GameId, e.PlayedOn, e.Score, detail));
                void First(string key, string detail)
                {
                    if (once.Add(key)) Add(key, detail);
                }

                if (best is { } previous && count > PersonalBestMinGames && e.Score > previous)
                {
                    Add("personal-best", $"{e.Score} Punkte (bisher {previous})");
                }

                best = Math.Max(best ?? 0, e.Score);

                if (e.Score >= 150) First("score-150", $"{e.Score} Punkte");
                if (e.Score >= 200) First("score-200", $"{e.Score} Punkte");
                if (e.Score >= 250) First("score-250", $"{e.Score} Punkte");
                if (seriesByGame.TryGetValue((e.GameId, e.PlayerId), out var total))
                {
                    if (total >= 450) First("series-450", $"Serie mit {total} Punkten");
                    if (total >= 600) First("series-600", $"Serie mit {total} Punkten");
                }
                if (h.Turkeys > 0) First("turkey", h.LongestStrikeStreak > 3 ? $"{h.LongestStrikeStreak} Strikes in Folge" : "3 Strikes in Folge");
                if (h.IsClean) First("clean", $"{e.Score} Punkte ohne offenen Frame");
                if (count is 25 or 50 or 100) First($"games-{count}", $"{count}. Spiel");
            }
        }

        // Übersicht je Spieler: erstes Erreichen und Häufigkeit (wie oft die Bedingung insgesamt erfüllt wurde).
        var players = games
            .GroupBy(g => (g.Input.PlayerId, g.Input.PlayerName))
            .OrderBy(p => p.Key.PlayerName)
            .Select(p =>
            {
                var firsts = events.Where(ev => ev.PlayerId == p.Key.PlayerId).GroupBy(ev => ev.Key).ToDictionary(g => g.Key, g => g.First());
                int Times(string key) => key switch
                {
                    "personal-best" => events.Count(ev => ev.PlayerId == p.Key.PlayerId && ev.Key == key),
                    "score-150" => p.Count(g => g.Input.Score >= 150),
                    "score-200" => p.Count(g => g.Input.Score >= 200),
                    "score-250" => p.Count(g => g.Input.Score >= 250),
                    "series-450" => series.Count(s => s.Last.PlayerId == p.Key.PlayerId && s.Total >= 450),
                    "series-600" => series.Count(s => s.Last.PlayerId == p.Key.PlayerId && s.Total >= 600),
                    "turkey" => p.Sum(g => g.Highlights.Turkeys),
                    "clean" => p.Count(g => g.Highlights.IsClean),
                    _ => 1,
                };

                return new PlayerMilestones(
                    p.Key.PlayerId,
                    p.Key.PlayerName,
                    p.Count(),
                    [.. Definitions.Where(d => firsts.ContainsKey(d.Key)).Select(d => new PlayerMilestone(d.Key, firsts[d.Key].PlayedOn, firsts[d.Key].GameId, Times(d.Key)))]);
            })
            .ToList();

        var ordered = events
            .Where(ev => InRange(ev.PlayedOn))
            .OrderBy(ev => ev.PlayedOn).ThenBy(ev => ev.GameId).ThenBy(ev => ev.PlayerName)
            .ThenBy(ev => Definitions.ToList().FindIndex(d => d.Key == ev.Key))
            .ToList();

        return new RecordBookResult(categories, Definitions, players, ordered);
    }

    /// <summary>Eine Serie: Summe der ersten <see cref="SeriesGames"/> Spiele eines Spielers an einem Abend.</summary>
    /// <param name="Last">Das Spiel, das die Serie abschließt.</param>
    public sealed record SeriesResult(RecordInput Last, int Total);

    /// <summary>Alle vollständigen Serien; Abende mit weniger als <see cref="SeriesGames"/> Spielen ergeben keine Serie.</summary>
    public static IReadOnlyList<SeriesResult> Series(IEnumerable<RecordInput> games) =>
    [
        .. games
            .GroupBy(e => (e.PlayerId, e.PlayedOn))
            .Select(day => day.OrderBy(e => e.GameId).Take(SeriesGames).ToList())
            .Where(first => first.Count == SeriesGames)
            .Select(first => new SeriesResult(first[^1], first.Sum(e => e.Score)))
            .OrderBy(s => s.Last.PlayedOn).ThenBy(s => s.Last.GameId),
    ];

    private static RecordEntry Entry(RecordInput e, double value) => new(e.PlayerId, e.PlayerName, e.GameId, e.PlayedOn, value);

    private static RecordCategory Top(string key, string title, string description, string unit, IEnumerable<RecordEntry> entries) =>
        new(key, title, description, unit,
        [
            .. entries
                .Where(e => e.Value > 0)
                .GroupBy(e => e.PlayerId)
                .Select(g => g.OrderByDescending(e => e.Value).ThenBy(e => e.PlayedOn).ThenBy(e => e.GameId).First())
                .OrderByDescending(e => e.Value).ThenBy(e => e.PlayedOn).ThenBy(e => e.GameId)
                .Take(TopCount),
        ]);
}
