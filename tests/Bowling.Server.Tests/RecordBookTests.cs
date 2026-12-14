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
    public void Game_count_milestones()
    {
        var result = RecordBook.Build(Enumerable.Range(1, 25).Select(i => Game(i, i, 1, "Anna", Pins(1))));
        var e = Assert.Single(result.Events, ev => ev.Key == "games-25");
        Assert.Equal(25, e.GameId);
    }
}
