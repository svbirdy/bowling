/** Breite der Klassen im Histogramm (Punkte) */
export const BIN_WIDTH = 10

export interface Summary {
  games: number
  average: number
  median: number
  /** Anzahl Spiele je Klasse */
  counts: number[]
}

/** Spiele, Schnitt, Median und Anzahl je Klasse (Klassen ab firstBin, je BIN_WIDTH Punkte breit) */
export function summarize(scores: number[], firstBin: number, bins: number): Summary {
  const counts = new Array<number>(bins).fill(0)
  // Häufigkeit je Punktzahl (ganze Zahlen von 0 bis 300): Der Median ergibt sich daraus ohne Sortieren, auch bei
  // hunderttausenden Ergebnissen über viele Jahre.
  const perScore = new Uint32Array(MAX_SCORE + 1)
  let sum = 0
  for (const s of scores) {
    counts[Math.min(bins - 1, Math.floor((s - firstBin) / BIN_WIDTH))]++
    perScore[s]++
    sum += s
  }
  return { games: scores.length, average: sum / Math.max(1, scores.length), median: median(perScore, scores.length), counts }
}

const MAX_SCORE = 300

/** Median aus der Häufigkeit je Punktzahl: bei gerader Anzahl der Mittelwert der beiden mittleren Ergebnisse. */
function median(perScore: Uint32Array, count: number): number {
  if (count === 0) return NaN
  // n-tes Ergebnis (ab 0) in aufsteigender Reihenfolge
  const nth = (n: number) => {
    let seen = 0
    for (let score = 0; score < perScore.length; score++) {
      seen += perScore[score]
      if (seen > n) return score
    }
    return perScore.length - 1
  }
  const mid = Math.floor(count / 2)
  return count % 2 ? nth(mid) : (nth(mid - 1) + nth(mid)) / 2
}
