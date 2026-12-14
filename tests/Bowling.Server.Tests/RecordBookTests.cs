using Bowling.Server.Domain;

namespace Bowling.Server.Tests;

public class GameHighlightsTests
{
    private static int[] Open(int frames) => [.. Enumerable.Repeat(new[] { 3, 4 }, frames).SelectMany(f => f)];

    [Fact]
    public void Perfect_game_has_twelve_strikes_in_a_row()
    {
        var h = GameHighlights.Analyze([.. Enumerable.Repeat(10, 12)]);
        Assert.Equal(new GameHighlights(12, 1, true), h);
    }

    [Fact]
    public void Separate_strike_runs_are_counted_as_turkeys()
    {
        // X X X | 3 4 | X X X X | 3 4 | 3 4  → Serien 3 und 4
        int[] rolls = [10, 10, 10, 3, 4, 10, 10, 10, 10, 3, 4, 3, 4];
        Assert.Equal(new GameHighlights(4, 2, false), GameHighlights.Analyze(rolls));
    }

    [Fact]
    public void Two_strikes_are_no_turkey()
    {
        int[] rolls = [10, 10, .. Open(8)];
        Assert.Equal(new GameHighlights(2, 0, false), GameHighlights.Analyze(rolls));
    }

    [Fact]
    public void Tenth_frame_strike_after_spare_starts_new_run()
    {
        // Frames 1–7 offen, 8–9 Strikes, 10.: X X X → 5 in Folge
        int[] rolls = [.. Open(7), 10, 10, 10, 10, 10];
        Assert.Equal(5, GameHighlights.Analyze(rolls).LongestStrikeStreak);

        // 10.: Spare, dann Strike → neues Pin-Bild, Serie 9.+(Spare bricht) → längste 1
        int[] spareThenStrike = [.. Open(9), 6, 4, 10];
        Assert.Equal(1, GameHighlights.Analyze(spareThenStrike).LongestStrikeStreak);
    }

    [Fact]
    public void Ten_pins_after_strike_and_gutter_is_a_spare_not_a_strike()
    {
        int[] rolls = [.. Open(9), 10, 0, 10];
        Assert.Equal(1, GameHighlights.Analyze(rolls).LongestStrikeStreak);
    }

    [Fact]
    public void Clean_game_needs_strike_or_spare_in_every_frame()
    {
        Assert.True(GameHighlights.Analyze([.. Enumerable.Repeat(5, 21)]).IsClean);
        Assert.False(GameHighlights.Analyze([.. Enumerable.Repeat(5, 18), 5, 4]).IsClean);
    }
}

public class RecordBookTests
{
    private static int[] Pins(int perRoll) => [.. Enumerable.Repeat(perRoll, 20)]; // Ergebnis = 20 × perRoll, ohne Strikes/Spares

    private static RecordInput Game(int gameId, int day, int playerId, string name, int[] rolls)
    {
        var score = BowlingScorer.Score(rolls);
        return new RecordInput(gameId, new DateOnly(2026, 6, day), playerId, name, rolls, score.Total, score.Strikes, score.Spares);
    }

    [Fact]
    public void Top_lists_keep_each_players_best_value_and_prefer_the_earlier_on_ties()
    {
        var result = RecordBook.Build(
        [
            Game(1, 1, 1, "Anna", Pins(4)), // 80
            Game(2, 2, 1, "Anna", Pins(3)), // 60
            Game(2, 2, 2, "Bernd", Pins(4)), // 80, später als Anna
            Game(3, 3, 3, "Carla", [.. Enumerable.Repeat(10, 12)]), // 300
        ]);

        var best = result.Categories.Single(c => c.Key == "best-game");
        Assert.Equal([("Carla", 300.0), ("Anna", 80.0), ("Bernd", 80.0)], best.Top.Select(e => (e.PlayerName, e.Value)));
        Assert.Equal(1, best.Top[1].GameId);

        var streak = result.Categories.Single(c => c.Key == "strike-streak");
        Assert.Equal(("Carla", 12.0), (Assert.Single(streak.Top).PlayerName, streak.Top[0].Value));
    }

    [Fact]
    public void Best_evening_needs_at_least_two_games()
    {
        var result = RecordBook.Build(
        [
            Game(1, 1, 1, "Anna", Pins(4)),
            Game(2, 1, 1, "Anna", Pins(2)), // Abend: (80 + 40) / 2 = 60
            Game(3, 2, 2, "Bernd", Pins(4)), // nur ein Spiel → zählt nicht
        ]);

        var evening = result.Categories.Single(c => c.Key == "best-evening");
        var entry = Assert.Single(evening.Top);
        Assert.Equal(("Anna", 60.0, 1), (entry.PlayerName, entry.Value, entry.GameId));
    }

    [Fact]
    public void Milestones_are_reached_once_and_personal_bests_only_after_a_few_games()
    {
        int[] turkey = [10, 10, 10, .. Enumerable.Repeat(0, 14)]; // 30+20+10 = 60
        var result = RecordBook.Build(
        [
            Game(1, 1, 1, "Anna", Pins(2)), // 40
            Game(2, 2, 1, "Anna", Pins(3)), // 60 – Steigerung, aber erst 2. Spiel
            Game(3, 3, 1, "Anna", Pins(1)), // 20
            Game(4, 4, 1, "Anna", Pins(4)), // 80 – 4. Spiel, neue Bestleistung
            Game(5, 5, 1, "Anna", turkey), // 60 – Turkey
            Game(6, 6, 1, "Anna", turkey), // zweiter Turkey: kein neues Ereignis
            Game(7, 7, 1, "Anna", [.. Enumerable.Repeat(10, 12)]), // 300
        ]);

        // Turkey nur beim ersten Mal, die 300 bringt alle Punkte-Meilensteine und das saubere Spiel.
        Assert.Equal(
            [
                (4, "personal-best"),
                (5, "turkey"),
                (7, "personal-best"),
                (7, "score-150"),
                (7, "score-200"),
                (7, "score-250"),
                (7, "clean"),
            ],
            result.Events.Select(e => (e.GameId, e.Key)));

        Assert.Single(result.Events, e => e.Key == "turkey");
        Assert.Equal("80 Punkte (bisher 60)", result.Events.First(e => e.Key == "personal-best").Detail);

        var anna = Assert.Single(result.Players);
        Assert.Equal(7, anna.Games);
        var turkeyStatus = anna.Milestones.Single(m => m.Key == "turkey");
        Assert.Equal((new DateOnly(2026, 6, 5), 5, 3), (turkeyStatus.FirstOn, turkeyStatus.FirstGameId, turkeyStatus.Count));
        Assert.Equal(2, anna.Milestones.Single(m => m.Key == "personal-best").Count);
        Assert.DoesNotContain(anna.Milestones, m => m.Key == "games-25");

        // Zuletzt erreicht: auch ohne eigenes Ereignis das letzte Spiel, das die Bedingung erfüllt.
        Assert.Equal(
            (new DateOnly(2026, 6, 7), 7, "12 Strikes in Folge"),
            (turkeyStatus.LastOn, turkeyStatus.LastGameId, turkeyStatus.LastDetail));
        var personalBest = anna.Milestones.Single(m => m.Key == "personal-best");
        Assert.Equal((7, "300 Punkte (bisher 80)"), (personalBest.LastGameId, personalBest.LastDetail));
    }

    [Fact]
    public void Last_reached_uses_whole_history_and_ignores_the_date_range()
    {
        int[] spares = [.. Enumerable.Repeat(5, 21)]; // 150
        var result = RecordBook.Build(
            [
                Game(1, 1, 1, "Anna", spares), // 1.6.: erstes 150er
                // 10.6. und 11.6.: je eine 450er-Serie, das letzte 150er ist Spiel 7
                Game(2, 10, 1, "Anna", spares),
                Game(3, 10, 1, "Anna", spares),
                Game(4, 10, 1, "Anna", spares),
                Game(5, 11, 1, "Anna", spares),
                Game(6, 11, 1, "Anna", spares),
                Game(7, 11, 1, "Anna", spares),
                Game(8, 20, 1, "Anna", Pins(4)), // 20.6.: 80, als einziges Spiel im Zeitraum
            ],
            from: new DateOnly(2026, 6, 20));

        // Im Zeitraum gibt es keine Ereignisse zu diesen Meilensteinen …
        Assert.DoesNotContain(result.Events, e => e.Key is "score-150" or "series-450");

        // … der Stand je Spieler kennt trotzdem das letzte Erreichen.
        var anna = result.Players.Single();
        var score150 = anna.Milestones.Single(m => m.Key == "score-150");
        Assert.Equal(
            (1, new DateOnly(2026, 6, 11), 7, "150 Punkte"),
            (score150.FirstGameId, score150.LastOn, score150.LastGameId, score150.LastDetail));
        var series450 = anna.Milestones.Single(m => m.Key == "series-450");
        Assert.Equal((4, 7, "Serie mit 450 Punkten"), (series450.FirstGameId, series450.LastGameId, series450.LastDetail));
    }

    [Fact]
    public void Date_range_limits_top_lists_and_events_but_first_time_milestones_use_whole_history()
    {
        var games = new[]
        {
            Game(1, 1, 1, "Anna", [.. Enumerable.Repeat(10, 12)]), // 300 am 1.6. – erstes 150er/200er/250er
            Game(2, 10, 1, "Anna", Pins(4)), // 80
            Game(3, 11, 1, "Anna", [.. Enumerable.Repeat(10, 11), 9]), // 299 am 11.6.
        };

        var result = RecordBook.Build(games, from: new DateOnly(2026, 6, 10), to: new DateOnly(2026, 6, 30));

        // Bestenliste nur aus dem Zeitraum: die 300 vom 1.6. zählt nicht.
        Assert.Equal(299, result.Categories.Single(c => c.Key == "best-game").Top.Single().Value);

        // Die 299 ist kein "erstes 150er/200er/250er" mehr (das war am 1.6.), daher keine solchen Ereignisse im Zeitraum.
        Assert.DoesNotContain(result.Events, e => e.Key.StartsWith("score-"));
        Assert.All(result.Events, e => Assert.True(e.PlayedOn >= new DateOnly(2026, 6, 10)));

        // Die Übersicht je Spieler bleibt für die ganze Geschichte.
        Assert.Equal(new DateOnly(2026, 6, 1), result.Players.Single().Milestones.Single(m => m.Key == "score-250").FirstOn);
    }

    [Fact]
    public void Series_is_the_sum_of_the_first_three_games_of_an_evening()
    {
        int[] perfect = [.. Enumerable.Repeat(10, 12)]; // 300
        int[] spares = [.. Enumerable.Repeat(5, 21)]; // 150
        var result = RecordBook.Build(
        [
            // 1.6.: 300 + 150 + 80 = 530; das 4. Spiel (300) gehört nicht mehr zur Serie.
            Game(1, 1, 1, "Anna", perfect),
            Game(2, 1, 1, "Anna", spares),
            Game(3, 1, 1, "Anna", Pins(4)),
            Game(4, 1, 1, "Anna", perfect),
            Game(1, 1, 2, "Bernd", spares), // nur zwei Spiele → keine Serie
            Game(2, 1, 2, "Bernd", spares),
            // 2.6.: nur zwei Spiele → keine Serie, trotz 600 Punkten.
            Game(5, 2, 1, "Anna", perfect),
            Game(6, 2, 1, "Anna", perfect),
            // 3.6.: 300 + 300 + 80 = 680
            Game(7, 3, 1, "Anna", perfect),
            Game(8, 3, 1, "Anna", perfect),
            Game(9, 3, 1, "Anna", Pins(4)),
        ]);

        var best = result.Categories.Single(c => c.Key == "best-series");
        var entry = Assert.Single(best.Top);
        Assert.Equal(("Anna", 680.0, 9, new DateOnly(2026, 6, 3)), (entry.PlayerName, entry.Value, entry.GameId, entry.PlayedOn));

        Assert.Equal(
            [(3, "series-450", "Serie mit 530 Punkten"), (9, "series-600", "Serie mit 680 Punkten")],
            result.Events.Where(e => e.Key.StartsWith("series-")).Select(e => (e.GameId, e.Key, e.Detail)));

        var anna = result.Players.Single(p => p.PlayerName == "Anna");
        Assert.Equal(2, anna.Milestones.Single(m => m.Key == "series-450").Count);
        Assert.Equal(1, anna.Milestones.Single(m => m.Key == "series-600").Count);
        Assert.DoesNotContain(result.Players.Single(p => p.PlayerName == "Bernd").Milestones, m => m.Key.StartsWith("series-"));
    }

    [Fact]
    public void Series_uses_game_order_within_the_evening()
    {
        // Eingabe ungeordnet: Die ersten drei Spiele nach Spiel-Nr. sind 1, 2, 3 → 20 + 40 + 60 = 120 (nicht 80 aus Spiel 4).
        var series = RecordBook.Series(
        [
            Game(4, 1, 1, "Anna", Pins(4)),
            Game(2, 1, 1, "Anna", Pins(2)),
            Game(3, 1, 1, "Anna", Pins(3)),
            Game(1, 1, 1, "Anna", Pins(1)),
        ]);

        var s = Assert.Single(series);
        Assert.Equal((120, 3), (s.Total, s.Last.GameId));
    }

    [Fact]
    public void Game_count_milestones()
    {
        var result = RecordBook.Build(Enumerable.Range(1, 25).Select(i => Game(i, i, 1, "Anna", Pins(1))));
        var e = Assert.Single(result.Events, ev => ev.Key == "games-25");
        Assert.Equal(25, e.GameId);
    }
}
