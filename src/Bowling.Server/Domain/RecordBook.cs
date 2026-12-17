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

/// <summary>
/// Stand eines Meilensteins für einen Spieler: wann zuerst und zuletzt erreicht, mit welchem Wert zuletzt, und wie oft
/// insgesamt. Gilt immer für die ganze Geschichte, unabhängig vom Zeitraum.
/// </summary>
public sealed record PlayerMilestone(string Key, DateOnly FirstOn, int FirstGameId, int Count, DateOnly LastOn, int LastGameId, string LastDetail);

public sealed record PlayerMilestones(int PlayerId, string PlayerName, int Games, IReadOnlyList<PlayerMilestone> Milestones);

/// <summary>
/// Der vom Zeitraum unabhängige Teil des Rekordbuchs: alle Spiele mit ihren Besonderheiten, Serien, Meilensteine und
/// die Übersicht je Spieler. Einmal je Datenstand berechnet; jeder Zeitraum braucht danach nur noch die Bestenlisten.
/// </summary>
public sealed class RecordHistory
{
    internal RecordHistory(
        IReadOnlyList<(RecordInput Input, GameHighlights Highlights)> games,
        IReadOnlyList<RecordBook.SeriesResult> series,
        IReadOnlyList<PlayerMilestones> players,
        IReadOnlyList<MilestoneEvent> events)
    {
        Games = games;
        Series = series;
        Players = players;
        Events = events;
    }

    /// <summary>Alle Spiele nach Datum, Spiel und Spieler.</summary>
    internal IReadOnlyList<(RecordInput Input, GameHighlights Highlights)> Games { get; }

    /// <summary>Alle Serien nach Datum und Spiel.</summary>
    internal IReadOnlyList<RecordBook.SeriesResult> Series { get; }

    public IReadOnlyList<PlayerMilestones> Players { get; }

    /// <summary>Alle Meilenstein-Ereignisse in der Reihenfolge der Ausgabe.</summary>
    internal IReadOnlyList<MilestoneEvent> Events { get; }
}

/// <summary>Rekorde und Meilensteine, wie <c>GET /api/stats/records</c> sie liefert.</summary>
/// <param name="Players">Stand je Meilenstein und Spieler, immer über die ganze Geschichte.</param>
/// <param name="Events">Alle Meilenstein-Ereignisse, chronologisch.</param>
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

    private static readonly Dictionary<string, int> DefinitionOrder = Definitions.Select((d, i) => (d.Key, i)).ToDictionary(x => x.Key, x => x.i);

    /// <param name="input">Alle abgeschlossenen Spiele (die ganze Geschichte).</param>
    /// <param name="from">Beginn des Zeitraums für Bestenlisten und Meilenstein-Ereignisse (optional).</param>
    /// <param name="to">Ende des Zeitraums (optional). Die Übersicht je Spieler gilt immer für die ganze Geschichte.</param>
    public static RecordBookResult Build(IEnumerable<RecordInput> input, DateOnly? from = null, DateOnly? to = null) =>
        ForRange(Prepare(input), from, to);

    /// <summary>Bestenlisten und Ereignisse eines Zeitraums aus dem vorbereiteten Teil; die Übersicht je Spieler bleibt.</summary>
    public static RecordBookResult ForRange(RecordHistory history, DateOnly? from = null, DateOnly? to = null)
    {
        bool InRange(DateOnly d) => (from is null || d >= from) && (to is null || d <= to);

        var inRange = history.Games.Where(g => InRange(g.Input.PlayedOn)).ToList();
        var series = history.Series;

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

        return new RecordBookResult(categories, Definitions, history.Players, [.. history.Events.Where(ev => InRange(ev.PlayedOn))]);
    }

    /// <param name="input">Alle abgeschlossenen Spiele (die ganze Geschichte, damit „erstmals erreicht“ stimmt).</param>
    public static RecordHistory Prepare(IEnumerable<RecordInput> input)
    {
        var games = input
            .OrderBy(e => e.PlayedOn).ThenBy(e => e.GameId).ThenBy(e => e.PlayerId)
            .Select(e => (Input: e, Highlights: GameHighlights.Analyze(e.Rolls)))
            .ToList();

        // Serien (erste drei Spiele eines Spielers an einem Abend), gemerkt am Spiel, das die Serie abschließt.
        var series = Series(games.Select(g => g.Input));
        var seriesByGame = series.ToDictionary(s => (s.Last.GameId, s.Last.PlayerId), s => s.Total);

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

                if (e.Score >= 150) First("score-150", ScoreDetail(e.Score));
                if (e.Score >= 200) First("score-200", ScoreDetail(e.Score));
                if (e.Score >= 250) First("score-250", ScoreDetail(e.Score));
                if (seriesByGame.TryGetValue((e.GameId, e.PlayerId), out var total))
                {
                    if (total >= 450) First("series-450", SeriesDetail(total));
                    if (total >= 600) First("series-600", SeriesDetail(total));
                }
                if (h.Turkeys > 0) First("turkey", TurkeyDetail(h));
                if (h.IsClean) First("clean", CleanDetail(e.Score));
                if (count is 25 or 50 or 100) First($"games-{count}", $"{count}. Spiel");
            }
        }

        // Übersicht je Spieler: erstes und letztes Erreichen und Häufigkeit (wie oft die Bedingung insgesamt erfüllt wurde).
        // Ereignisse und Serien einmal nach Spieler gruppiert: Über 20 Jahre und Hunderte Spieler wäre es sonst zu langsam,
        // für jeden Spieler alle zu durchsuchen.
        var eventsByPlayer = events.ToLookup(ev => ev.PlayerId);
        var seriesByPlayer = series.ToLookup(s => s.Last.PlayerId);
        var players = games
            .GroupBy(g => (g.Input.PlayerId, g.Input.PlayerName))
            .OrderBy(p => p.Key.PlayerName)
            .Select(p =>
            {
                var playerEvents = eventsByPlayer[p.Key.PlayerId].ToList();
                var firsts = playerEvents.GroupBy(ev => ev.Key).ToDictionary(g => g.Key, g => g.First());
                var playerSeries = seriesByPlayer[p.Key.PlayerId].ToList();

                // Das letzte Spiel, in dem die Bedingung erfüllt war (Ereignisse gibt es meist nur beim ersten Mal).
                (DateOnly On, int GameId, string Detail) Last(string key)
                {
                    (DateOnly, int, string) LastGame(Func<GameHighlights, RecordInput, bool> met, Func<GameHighlights, RecordInput, string> detail)
                    {
                        var (e, h) = p.Last(g => met(g.Highlights, g.Input));
                        return (e.PlayedOn, e.GameId, detail(h, e));
                    }

                    (DateOnly, int, string) LastSeries(int min)
                    {
                        var s = playerSeries.Last(s => s.Total >= min);
                        return (s.Last.PlayedOn, s.Last.GameId, SeriesDetail(s.Total));
                    }

                    (DateOnly, int, string) LastEvent()
                    {
                        var ev = playerEvents.Last(ev => ev.Key == key);
                        return (ev.PlayedOn, ev.GameId, ev.Detail);
                    }

                    return key switch
                    {
                        "score-150" => LastGame((_, e) => e.Score >= 150, (_, e) => ScoreDetail(e.Score)),
                        "score-200" => LastGame((_, e) => e.Score >= 200, (_, e) => ScoreDetail(e.Score)),
                        "score-250" => LastGame((_, e) => e.Score >= 250, (_, e) => ScoreDetail(e.Score)),
                        "series-450" => LastSeries(450),
                        "series-600" => LastSeries(600),
                        "turkey" => LastGame((h, _) => h.Turkeys > 0, (h, _) => TurkeyDetail(h)),
                        "clean" => LastGame((h, _) => h.IsClean, (_, e) => CleanDetail(e.Score)),
                        // Bestleistungen haben ein Ereignis je Mal, Spielzahlen gibt es nur einmal.
                        _ => LastEvent(),
                    };
                }
                int Times(string key) => key switch
                {
                    "personal-best" => playerEvents.Count(ev => ev.Key == key),
                    "score-150" => p.Count(g => g.Input.Score >= 150),
                    "score-200" => p.Count(g => g.Input.Score >= 200),
                    "score-250" => p.Count(g => g.Input.Score >= 250),
                    "series-450" => playerSeries.Count(s => s.Total >= 450),
                    "series-600" => playerSeries.Count(s => s.Total >= 600),
                    "turkey" => p.Sum(g => g.Highlights.Turkeys),
                    "clean" => p.Count(g => g.Highlights.IsClean),
                    _ => 1,
                };

                return new PlayerMilestones(
                    p.Key.PlayerId,
                    p.Key.PlayerName,
                    p.Count(),
                    [
                        .. Definitions.Where(d => firsts.ContainsKey(d.Key)).Select(d =>
                        {
                            var (lastOn, lastGameId, lastDetail) = Last(d.Key);
                            return new PlayerMilestone(d.Key, firsts[d.Key].PlayedOn, firsts[d.Key].GameId, Times(d.Key), lastOn, lastGameId, lastDetail);
                        }),
                    ]);
            })
            .ToList();

        List<MilestoneEvent> ordered =
        [
            .. events
                .OrderBy(ev => ev.PlayedOn).ThenBy(ev => ev.GameId).ThenBy(ev => ev.PlayerName)
                .ThenBy(ev => DefinitionOrder[ev.Key]),
        ];

        return new RecordHistory(games, series, players, ordered);
    }

    private static string ScoreDetail(int score) => $"{score} Punkte";

    private static string SeriesDetail(int total) => $"Serie mit {total} Punkten";

    private static string TurkeyDetail(GameHighlights h) => h.LongestStrikeStreak > 3 ? $"{h.LongestStrikeStreak} Strikes in Folge" : "3 Strikes in Folge";

    private static string CleanDetail(int score) => $"{score} Punkte ohne offenen Frame";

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
