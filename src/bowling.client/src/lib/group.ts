/**
 * Hängt einen Wert an die Liste unter `key` an (legt sie bei Bedarf an). Statt die Liste je Wert neu zu kopieren
 * (`[...alt, neu]`): Das wäre bei tausenden Ergebnissen je Spieler über viele Jahre quadratisch.
 */
export function pushTo<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key)
  if (list) list.push(value)
  else map.set(key, [value])
}
