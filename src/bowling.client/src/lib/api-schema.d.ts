/**
 * Automatisch erzeugt aus openapi.json (npm run api:typen, openapi-typesafe). Nicht von Hand ändern: Die Typen folgen
 * den DTOs des Servers. Verwendet werden sie über types.ts und api.ts.
 */

export interface paths {
    "/api/info": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["InfoDto"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/stats": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: {
                    from?: string;
                    to?: string;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PlayerStatsDto"][];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/stats/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: {
                    from?: string;
                    to?: string;
                    after?: string;
                    games?: number;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ScoreHistoryPageDto"];
                    };
                };
                /** @description Bad Request */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/problem+json": components["schemas"]["HttpValidationProblemDetails"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/stats/records": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: {
                    from?: string;
                    to?: string;
                    gameId?: number;
                    playerId?: number;
                    events?: number;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RecordBookResult"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/stats/teams": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: {
                    from?: string;
                    to?: string;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["TeamStatsDto"][];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/stats/frames": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: {
                    from?: string;
                    to?: string;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PlayerFrameStatsDto"][];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/events": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "text/event-stream": unknown;
                    };
                    itemContent: {
                        "text/event-stream": {
                            data: components["schemas"]["DataChangeDto"];
                            event?: string;
                            id?: string;
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/players": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: {
                    teamId?: number;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PlayerDto"][];
                    };
                };
            };
        };
        put?: never;
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": components["schemas"]["SavePlayerRequest"];
                };
            };
            responses: {
                /** @description Created */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PlayerDto"];
                    };
                };
                /** @description Bad Request */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/problem+json": components["schemas"]["HttpValidationProblemDetails"];
                    };
                };
                /** @description Conflict */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": string;
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/players/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: number;
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": components["schemas"]["SavePlayerRequest"];
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PlayerDto"];
                    };
                };
                /** @description Bad Request */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/problem+json": components["schemas"]["HttpValidationProblemDetails"];
                    };
                };
                /** @description Not Found */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                /** @description Conflict */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": string;
                    };
                };
            };
        };
        post?: never;
        delete: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: number;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description No Content */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                /** @description Not Found */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                /** @description Conflict */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": string;
                    };
                };
            };
        };
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/teams": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["TeamDto"][];
                    };
                };
            };
        };
        put?: never;
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": components["schemas"]["SaveTeamRequest"];
                };
            };
            responses: {
                /** @description Created */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["TeamDto"];
                    };
                };
                /** @description Bad Request */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/problem+json": components["schemas"]["HttpValidationProblemDetails"];
                    };
                };
                /** @description Conflict */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": string;
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/teams/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: number;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["TeamDto"];
                    };
                };
                /** @description Not Found */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
            };
        };
        put: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: number;
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": components["schemas"]["SaveTeamRequest"];
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["TeamDto"];
                    };
                };
                /** @description Bad Request */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/problem+json": components["schemas"]["HttpValidationProblemDetails"];
                    };
                };
                /** @description Not Found */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                /** @description Conflict */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": string;
                    };
                };
            };
        };
        post?: never;
        delete: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: number;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description No Content */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                /** @description Not Found */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
            };
        };
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/games": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: {
                    playerId?: number;
                    before?: string;
                    days?: number;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["GamePageDto"];
                    };
                };
                /** @description Bad Request */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/problem+json": components["schemas"]["HttpValidationProblemDetails"];
                    };
                };
            };
        };
        put?: never;
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": components["schemas"]["SaveGameRequest"];
                };
            };
            responses: {
                /** @description Created */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["GameDto"];
                    };
                };
                /** @description Bad Request */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/problem+json": components["schemas"]["HttpValidationProblemDetails"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/games/months": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: {
                    playerId?: number;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["GameMonthDto"][];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/games/running": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: {
                    playerId?: number;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["RunningGameDto"][];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/games/suggestions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: {
                    excludeGameId?: number;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["GameSuggestionsDto"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/games/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: number;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["GameDto"];
                    };
                };
                /** @description Not Found */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
            };
        };
        put: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: number;
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": components["schemas"]["SaveGameRequest"];
                };
            };
            responses: {
                /** @description OK */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["GameDto"];
                    };
                };
                /** @description Bad Request */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/problem+json": components["schemas"]["HttpValidationProblemDetails"];
                    };
                };
                /** @description Not Found */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                /** @description Conflict */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["GameDto"];
                    };
                };
            };
        };
        post?: never;
        delete: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: number;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description No Content */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                /** @description Not Found */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
            };
        };
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /** @description Eine Änderung an Spielen, Spielern oder Teams, wie sie an verbundene Geräte gemeldet wird. */
        DataChangeDto: {
            /** @description `game`, `player` oder `team`. */
            entity: string;
            /** @description `created`, `updated` oder `deleted`. */
            action: string;
            /** Format: int32 */
            id: number;
            /**
             * Format: date-time
             * @description Neuer Stand eines Spiels (sonst `null`).
             */
            updatedAtUtc: null | string;
            /** @description Kennung des Browser-Tabs, der die Änderung ausgelöst hat (Header `X-Client-Id`). */
            origin: null | string;
            /**
             * @description Ändert die Auswertungen: abgeschlossene Ergebnisse (Spieler, Punkte, Datum), Namen oder Teams. Ein weiterer Wurf in
             *     einem laufenden Spiel tut das nicht – Statistikseiten müssen dann nicht neu laden.
             * @default true
             */
            affectsResults: boolean;
        };
        /** @description Summen für eine Frame-Nummer (1–10) über mehrere Spiele. */
        FrameTotals: {
            /**
             * Format: int32
             * @description Frame-Nummer 1–10.
             */
            number: number;
            /**
             * Format: int32
             * @description Summe der Frame-Punkte inkl. Bonus.
             */
            scoreSum: number;
            /**
             * Format: int32
             * @description Frames, die mit einem Strike begonnen wurden.
             */
            strikes: number;
            /**
             * Format: int32
             * @description Frames, in denen mit dem zweiten Wurf abgeräumt wurde.
             */
            spares: number;
            /**
             * Format: int32
             * @description Frames, in denen nach zwei Würfen Pins stehen blieben.
             */
            open: number;
        };
        GameDto: {
            /** Format: int32 */
            id: number;
            /** Format: date */
            playedOn: string;
            location: null | string;
            notes: null | string;
            /** Format: date-time */
            createdAtUtc: string;
            /** Format: date-time */
            updatedAtUtc: string;
            entries: components["schemas"]["GameEntryDto"][];
        };
        GameEntryDto: {
            /** Format: int32 */
            playerId: number;
            playerName: string;
            /** Format: int32 */
            position: number;
            rolls: number[];
            /** Format: int32 */
            score: number;
            isComplete: boolean;
            /** Format: int32 */
            strikes: number;
            /** Format: int32 */
            spares: number;
            /**
             * Format: int32
             * @description Mitten im Spiel dazugekommen und reihum mitgespielt: um so viele Frames liegt der Spieler hinter den anderen (die
             *     fehlenden wirft er am Ende). 0: von Anfang an dabei oder fehlende Frames sofort nachgeholt. Bestimmt nur, wer am Zug ist.
             */
            framesBehind: number;
        };
        /** @description Ein Monat mit Spielen, für den Sprung in der Spieleliste. */
        GameMonthDto: {
            /** @description Monat als `yyyy-MM` */
            month: string;
            /**
             * Format: int32
             * @description Anzahl der Spieltage im Monat
             */
            days: number;
            /**
             * Format: int32
             * @description Anzahl der Spiele im Monat
             */
            games: number;
        };
        /** @description Eine Seite der Spieleliste: ganze Spieltage, der neueste zuerst. */
        GamePageDto: {
            items: components["schemas"]["GameDto"][];
            /**
             * Format: date
             * @description Für die nächste Seite als `before` übergeben; `null`, wenn es keine älteren Spiele gibt.
             */
            nextBefore: null | string;
        };
        /** @description Vorschläge für ein Spiel: zuletzt verwendete Orte (neueste zuerst) und die Aufstellung des letzten Spiels. */
        GameSuggestionsDto: {
            locations: string[];
            lastLineup: components["schemas"]["TeamMemberDto"][];
        };
        HttpValidationProblemDetails: {
            type?: null | string;
            title?: null | string;
            /** Format: int32 */
            status?: null | number;
            detail?: null | string;
            instance?: null | string;
            errors?: {
                [key: string]: string[];
            };
        };
        InfoDto: {
            hostName: string;
            fullyQualifiedHostName: null | string;
            /** Format: int32 */
            port: number;
            url: string;
            devServerUrl: null | string;
            ipAddresses: string[];
            environment: string;
            framework: string;
        };
        MilestoneDefinition: {
            key: string;
            title: string;
            description: string;
        };
        /** @description Ein erreichter Meilenstein in einem bestimmten Spiel. */
        MilestoneEvent: {
            key: string;
            title: string;
            /** Format: int32 */
            playerId: number;
            playerName: string;
            /** Format: int32 */
            gameId: number;
            /** Format: date */
            playedOn: string;
            /** Format: int32 */
            score: number;
            detail: string;
        };
        PlayerDto: {
            /** Format: int32 */
            id: number;
            name: string;
            /** Format: int32 */
            teamId: null | number;
            teamName: null | string;
            /** Format: date-time */
            createdAtUtc: string;
            /** Format: int32 */
            gamesPlayed: number;
            /**
             * Format: date
             * @description Datum des letzten Spiels (auch laufende); `null`, wenn der Spieler noch nie gespielt hat.
             */
            lastPlayedOn: null | string;
        };
        /** @description Auswertung auf Frame-Ebene für einen Spieler (Rohsummen; Quoten berechnet der Client). */
        PlayerFrameStatsDto: {
            /** Format: int32 */
            playerId: number;
            playerName: string;
            /** Format: int32 */
            games: number;
            frames: components["schemas"]["FrameTotals"][];
            /** @description Häufigkeit des ersten Wurfs je Frame, Index = umgeworfene Pins (0–10). */
            firstBallCounts: number[];
            /**
             * Format: int32
             * @description Alle Strikes inkl. Bonuswürfe im 10. Frame.
             */
            strikes: number;
            /**
             * Format: int32
             * @description Würfe auf ein volles Pin-Bild inkl. Bonuswürfe im 10. Frame (10–12 je Spiel).
             */
            strikeChances: number;
            /**
             * Format: int32
             * @description Alle Spares inkl. 10. Frame (auch X 7 /).
             */
            spares: number;
            /**
             * Format: int32
             * @description Würfe auf Restpins inkl. 3. Wurf im 10. Frame nach Strike + Restwurf.
             */
            spareChances: number;
            scores: components["schemas"]["ScoreTotalsDto"];
        };
        /**
         * @description Stand eines Meilensteins für einen Spieler: wann zuerst und zuletzt erreicht, mit welchem Wert zuletzt, und wie oft
         *     insgesamt. Gilt immer für die ganze Geschichte, unabhängig vom Zeitraum.
         */
        PlayerMilestone: {
            key: string;
            /** Format: date */
            firstOn: string;
            /** Format: int32 */
            firstGameId: number;
            /** Format: int32 */
            count: number;
            /** Format: date */
            lastOn: string;
            /** Format: int32 */
            lastGameId: number;
            lastDetail: string;
        };
        PlayerMilestones: {
            /** Format: int32 */
            playerId: number;
            playerName: string;
            /** Format: int32 */
            games: number;
            milestones: components["schemas"]["PlayerMilestone"][];
        };
        PlayerStatsDto: {
            /** Format: int32 */
            playerId: number;
            playerName: string;
            /** Format: int32 */
            gamesCompleted: number;
            /** Format: double */
            average: null | number;
            /** Format: int32 */
            best: null | number;
            /** Format: int32 */
            worst: null | number;
            /** Format: int32 */
            strikes: number;
            /** Format: int32 */
            spares: number;
            /** Format: double */
            strikesPerGame: null | number;
            /** Format: double */
            sparesPerGame: null | number;
            /** Format: int32 */
            wins: number;
            /** Format: date */
            lastPlayedOn: null | string;
            recentScores: number[];
        };
        /** @description Rekorde und Meilensteine, wie `GET /api/stats/records` sie liefert. */
        RecordBookResult: {
            categories: components["schemas"]["RecordCategory"][];
            definitions: components["schemas"]["MilestoneDefinition"][];
            /** @description Stand je Meilenstein und Spieler, immer über die ganze Geschichte. */
            players: components["schemas"]["PlayerMilestones"][];
            /** @description Alle Meilenstein-Ereignisse, chronologisch. */
            events: components["schemas"]["MilestoneEvent"][];
        };
        /** @description Bestenliste einer Kategorie: je Spieler sein bester Wert, die besten zuerst. */
        RecordCategory: {
            key: string;
            title: string;
            description: string;
            unit: string;
            top: components["schemas"]["RecordEntry"][];
        };
        /** @description Ein Eintrag in einer Bestenliste. */
        RecordEntry: {
            /** Format: int32 */
            playerId: number;
            playerName: string;
            /** Format: int32 */
            gameId: number;
            /** Format: date */
            playedOn: string;
            /** Format: double */
            value: number;
        };
        /** @description Ein laufendes Spiel mit seiner Nummer am Spieltag. */
        RunningGameDto: {
            game: components["schemas"]["GameDto"];
            /**
             * Format: int32
             * @description Nummer ab 1 unter den Spielen desselben Tages (nach Id), wie in der Spieleliste; mit Spielerfilter unter dessen Spielen.
             */
            number: number;
        };
        SaveGameEntryRequest: {
            /** Format: int32 */
            playerId: number;
            rolls: null | number[];
            /**
             * Format: int32
             * @description Reihum mitgespielt nach dem Dazukommen: um so viele Frames liegt der Spieler hinter den anderen, 0 bis 9. Ohne Angabe
             *     bleibt der bisherige Wert (neue Spieler: 0).
             */
            framesBehind?: null | number;
        };
        /** @description Spiel anlegen/ändern. */
        SaveGameRequest: {
            /** Format: date */
            playedOn: null | string;
            location: null | string;
            notes: null | string;
            entries: null | components["schemas"]["SaveGameEntryRequest"][];
            /**
             * Format: date-time
             * @description Beim Ändern: der Stand (DateTime GameDto.UpdatedAtUtc), auf dem die Änderung beruht. Wurde das Spiel inzwischen
             *     anderweitig geändert, antwortet der Server mit 409 und dem aktuellen Spiel. Ohne Angabe wird nicht geprüft.
             */
            expectedUpdatedAtUtc?: null | string;
        };
        /** @description Spieler anlegen/ändern. `TeamId = null` bedeutet: keinem Team zugeordnet. */
        SavePlayerRequest: {
            name: null | string;
            /** Format: int32 */
            teamId: null | number;
        };
        SaveTeamRequest: {
            name: null | string;
        };
        /** @description Ein Spiel der Ergebnis-Historie. */
        ScoreHistoryGameDto: {
            /** Format: int32 */
            gameId: number;
            /** Format: date */
            playedOn: string;
            /** @description Abwechselnd Spieler-ID und Ergebnis, nach Spielername sortiert. */
            scores: number[];
        };
        /**
         * @description Eine Seite der Ergebnis-Historie: alle Ergebnisse ganzer Spiele, chronologisch. Kompakt, weil über viele Jahre
         *     Hunderttausende Ergebnisse übertragen werden: Datum je Spiel und Name je Spieler nur einmal (halb so viel nach der
         *     Kompression wie mit beidem an jedem Ergebnis).
         */
        ScoreHistoryPageDto: {
            /** @description Namen der vorkommenden Spieler nach ID. */
            players: {
                [key: string]: string;
            };
            games: components["schemas"]["ScoreHistoryGameDto"][];
            /** @description Für die nächste Seite als `after` übergeben; `null`, wenn es keine weiteren Spiele gibt. */
            next: null | string;
        };
        /** @description Summen der Ergebnisse, aus denen das Spielerprofil Schnitt, Schwankung und Siegquote rechnet. */
        ScoreTotalsDto: {
            /**
             * Format: int64
             * @description Summe der Punkte aller Spiele.
             */
            sum: number;
            /**
             * Format: int64
             * @description Summe der quadrierten Punkte (für die Standardabweichung).
             */
            sumOfSquares: number;
            /**
             * Format: int32
             * @description Spiele mit mindestens einem weiteren abgeschlossenen Spielzettel.
             */
            gamesWithOpponents: number;
            /**
             * Format: int32
             * @description Davon gewonnen; bei Gleichstand zählt das Spiel für alle Besten.
             */
            wins: number;
        };
        /** @description Teamschnitt an einem Spieltag (alle abgeschlossenen Spiele der Mitglieder an diesem Datum). */
        TeamDayDto: {
            /** Format: date */
            playedOn: string;
            /** Format: double */
            average: number;
            /** Format: int32 */
            gamesCompleted: number;
        };
        TeamDto: {
            /** Format: int32 */
            id: number;
            name: string;
            /** Format: date-time */
            createdAtUtc: string;
            players: components["schemas"]["TeamMemberDto"][];
        };
        TeamMemberDto: {
            /** Format: int32 */
            id: number;
            name: string;
        };
        TeamMemberStatsDto: {
            /** Format: int32 */
            playerId: number;
            playerName: string;
            /** Format: int32 */
            gamesCompleted: number;
            /** Format: double */
            average: null | number;
        };
        /**
         * @description Statistik eines Teams nach aktueller Teamzugehörigkeit der Spieler.
         *     Ein Duell ist ein Spiel, an dem mindestens zwei Teams teilgenommen haben; gewonnen hat das Team mit dem höheren Schnitt
         *     (bei Gleichstand alle besten).
         */
        TeamStatsDto: {
            /** Format: int32 */
            teamId: number;
            teamName: string;
            members: components["schemas"]["TeamMemberStatsDto"][];
            /** Format: int32 */
            gamesCompleted: number;
            /** Format: double */
            average: null | number;
            /** Format: int32 */
            best: null | number;
            bestBy: null | string;
            /** Format: double */
            strikesPerGame: null | number;
            /** Format: double */
            sparesPerGame: null | number;
            /**
             * Format: int32
             * @description Spiele, an denen mindestens ein weiteres Team teilgenommen hat.
             */
            duelsPlayed: number;
            /**
             * Format: int32
             * @description Davon mit dem höchsten Teamschnitt (Gleichstand zählt für alle Besten).
             */
            duelsWon: number;
            history: components["schemas"]["TeamDayDto"][];
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type DataChangeDto = components['schemas']['DataChangeDto'];
export type FrameTotals = components['schemas']['FrameTotals'];
export type GameDto = components['schemas']['GameDto'];
export type GameEntryDto = components['schemas']['GameEntryDto'];
export type GameMonthDto = components['schemas']['GameMonthDto'];
export type GamePageDto = components['schemas']['GamePageDto'];
export type GameSuggestionsDto = components['schemas']['GameSuggestionsDto'];
export type HttpValidationProblemDetails = components['schemas']['HttpValidationProblemDetails'];
export type InfoDto = components['schemas']['InfoDto'];
export type MilestoneDefinition = components['schemas']['MilestoneDefinition'];
export type MilestoneEvent = components['schemas']['MilestoneEvent'];
export type PlayerDto = components['schemas']['PlayerDto'];
export type PlayerFrameStatsDto = components['schemas']['PlayerFrameStatsDto'];
export type PlayerMilestone = components['schemas']['PlayerMilestone'];
export type PlayerMilestones = components['schemas']['PlayerMilestones'];
export type PlayerStatsDto = components['schemas']['PlayerStatsDto'];
export type RecordBookResult = components['schemas']['RecordBookResult'];
export type RecordCategory = components['schemas']['RecordCategory'];
export type RecordEntry = components['schemas']['RecordEntry'];
export type RunningGameDto = components['schemas']['RunningGameDto'];
export type SaveGameEntryRequest = components['schemas']['SaveGameEntryRequest'];
export type SaveGameRequest = components['schemas']['SaveGameRequest'];
export type SavePlayerRequest = components['schemas']['SavePlayerRequest'];
export type SaveTeamRequest = components['schemas']['SaveTeamRequest'];
export type ScoreHistoryGameDto = components['schemas']['ScoreHistoryGameDto'];
export type ScoreHistoryPageDto = components['schemas']['ScoreHistoryPageDto'];
export type ScoreTotalsDto = components['schemas']['ScoreTotalsDto'];
export type TeamDayDto = components['schemas']['TeamDayDto'];
export type TeamDto = components['schemas']['TeamDto'];
export type TeamMemberDto = components['schemas']['TeamMemberDto'];
export type TeamMemberStatsDto = components['schemas']['TeamMemberStatsDto'];
export type TeamStatsDto = components['schemas']['TeamStatsDto'];
export type $defs = Record<string, never>;
export type operations = Record<string, never>;
