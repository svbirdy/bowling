import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { JoinDialog } from '../components/JoinDialog.tsx'
import { PinPad } from '../components/PinPad.tsx'
import { MilestoneLegend } from '../components/MilestoneLegend.tsx'
import { PlayerFilter } from '../components/PlayerFilter.tsx'
import { ScoreSheet } from '../components/ScoreSheet.tsx'
import { api, ApiError, onDataChanged } from '../lib/api.ts'
import { today } from '../lib/format.ts'
import { isNewerStamp, mergeDrafts, toDraft, type Draft, type Participant } from '../lib/gameDraft.ts'
import { liveConnectionSuspect, useDataChanges, useLiveStatus } from '../lib/liveUpdates.ts'
import { navigate } from '../lib/router.ts'
import { SEARCH_FROM } from '../lib/playerSearch.ts'
import { inputToPins, scoreGame } from '../lib/scoring.ts'
import { framesBehindOnJoin, nextUp } from '../lib/turn.ts'
import type { Game, Player } from '../lib/types.ts'
import { useAsync } from '../lib/useAsync.ts'

interface Props {
  /** Bestehendes Spiel bearbeiten; ohne ID wird ein neues Spiel angelegt. */
  gameId?: number
}

const emptyDraft = (): Draft => ({ playedOn: today(), location: '', notes: '', participants: [] })

/** So lange nach der letzten Änderung wird gewartet, bevor ein bestehendes Spiel automatisch gespeichert wird. */
export const AUTOSAVE_DELAY_MS = 700

/** Scheitert das Speichern vorübergehend (kein Netz, Server nicht erreichbar), so oft wird es von selbst wiederholt. */
export const SAVE_RETRY_MS = 5000

/** Wer laut den Würfen am Zug ist */
const turnPlayers = (participants: Participant[]) =>
  participants.map((p) => ({ playerId: p.playerId, state: scoreGame(p.rolls), framesBehind: p.framesBehind }))
const whoseTurn = (participants: Participant[]) => nextUp(turnPlayers(participants))

/** Hinweis am Spielzettel eines Spielers, der dazugekommen ist und reihum mitspielt */
const lateNote = (p: Participant) =>
  p.framesBehind > 0
    ? {
        text: `ab Frame ${p.framesBehind + 1} dabei`,
        title: `Ab Frame ${p.framesBehind + 1} der anderen dazugekommen: wirft reihum je einen Frame mit, die fehlenden ${p.framesBehind} am Ende`,
      }
    : undefined

/**
 * Wer nach einer Änderung von einem anderen Gerät ausgewählt ist: der Spieler am Zug (alle Geräte zeigen dasselbe).
 * Hat jemand hier einen Spieler selbst gewählt (`chosen`: zum Eintragen auf eigenem Gerät, zum Korrigieren), bleibt
 * der ausgewählt, solange er noch nicht fertig ist.
 */
function nextActive(current: number | null, chosen: boolean, after: Participant[]): number | null {
  const stays = chosen && after.some((p) => p.playerId === current && !scoreGame(p.rolls).isComplete)
  return stays ? current : (whoseTurn(after) ?? after[0]?.playerId ?? null)
}

/** Alle Spieler fertig: Das Spiel ist abgeschlossen und öffnet schreibgeschützt. */
const isFinished = (game: Game) => game.entries.length > 0 && game.entries.every((e) => e.isComplete)

const isGame = (value: unknown): value is Game =>
  typeof value === 'object' && value !== null && 'id' in value && 'updatedAtUtc' in value && Array.isArray((value as Game).entries)

export function GameEditorPage({ gameId }: Props) {
  const players = useAsync(() => api.players.list(), [])
  // Vorschläge für Ort/Bahn und die Aufstellung des letzten Spiels (ohne dieses Spiel)
  const suggestions = useAsync(() => api.games.suggestions(gameId), [gameId])
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(emptyDraft()))
  const [loading, setLoading] = useState(gameId !== undefined)
  const [activeId, setActiveId] = useState<number | null>(null)
  // Der aktive Spieler wurde hier selbst gewählt (Spielzettel angetippt, Rückgängig) und folgt nicht dem Spieler am Zug,
  // bis die Eingabe nach einem Frame von selbst weiterwechselt.
  const chosen = useRef(false)
  const [autoAdvance, setAutoAdvance] = useState(true)
  // Abgeschlossene Spiele öffnen schreibgeschützt (sie werden oft aus den Statistiken heraus angesehen, ein
  // versehentlicher Tastendruck würde sonst sofort gespeichert). „Bearbeiten“ gibt sie für Korrekturen frei.
  // Wird ein Spiel erst während der Eingabe fertig, bleibt es bearbeitbar (z. B. für Rückgängig).
  const [locked, setLocked] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  // Stand des Spiels auf dem Server, auf dem der Entwurf beruht (für die Konfliktprüfung beim Speichern)
  const [version, setVersion] = useState<string | null>(null)
  // Ein anderes Gerät hat dieselbe Stelle anders geändert (ließ sich nicht zusammenführen) – das ist dessen Fassung.
  const [conflict, setConflict] = useState<Game | null>(null)
  // Spieler-IDs der zuletzt eingetragenen Würfe: Rückgängig nimmt immer den letzten Wurf zurück,
  // auch wenn danach automatisch zum nächsten Spieler gewechselt wurde.
  const [history, setHistory] = useState<number[]>([])
  // Wer gerade dazukommen soll, solange die Rückfrage offen ist (nur bei einem laufenden Spiel)
  const [joining, setJoining] = useState<{ id: number; name: string }[] | null>(null)

  // Meilensteine und Bestleistungen dieses Spiels (nach jedem Speichern neu geladen).
  // Ein neues Spiel hat vor dem Speichern noch keine – dann auch keine Legende.
  const highlights = useAsync(
    () =>
      gameId === undefined
        ? Promise.resolve(null)
        : api.records({}, { gameId }).then((r) => ({ events: r.events, definitions: r.definitions })),
    [gameId, savedJson],
  )

  // Auf einem anderen Gerät gelöscht: nichts mehr automatisch speichern.
  const [gone, setGone] = useState(false)
  const removed = useRef(false)
  // Entwurf, dessen automatisches Speichern fehlgeschlagen ist. Er wird nicht im Takt der Eingabe neu gesendet, sondern
  // nach der nächsten Änderung, mit „Erneut speichern“ und bei vorübergehenden Fehlern (`retryable`) von selbst: sobald
  // Netz oder Live-Verbindung zurück sind, sonst alle SAVE_RETRY_MS.
  const [failedJson, setFailedJson] = useState<string | null>(null)
  const [retryable, setRetryable] = useState(false)

  const dirty = JSON.stringify(draft) !== savedJson
  const states = useMemo(() => new Map(draft.participants.map((p) => [p.playerId, scoreGame(p.rolls)])), [draft.participants])
  const active = draft.participants.find((p) => p.playerId === activeId) ?? null
  const activeState = active ? states.get(active.playerId)! : null
  const hasInvalid = [...states.values()].some((s) => s.error)

  // Aktuelle Werte für Rückrufe, die nach dem Rendern laufen (Speichern, Ereignisse anderer Geräte).
  const latest = useRef({ draft, savedJson, version })
  const saveInFlight = useRef(false)
  // Jeweils aktuelle Fassung von save/refresh für Effekte, die nicht bei jeder Änderung neu laufen sollen
  const actions = useRef<{ save: typeof save; refresh: typeof refresh } | null>(null)
  const refreshAfterSave = useRef(false)
  useLayoutEffect(() => {
    latest.current = { draft, savedJson, version }
  })

  /**
   * Setzt den Entwurf auf einen neuen Stand des Servers. `shown` ist, was angezeigt wird: der Stand selbst oder er
   * samt den eigenen, noch nicht gespeicherten Änderungen (die dann automatisch nachgespeichert werden).
   */
  const rebase = (game: Game, shown: Draft) => {
    const json = JSON.stringify(toDraft(game))
    latest.current = { draft: shown, savedJson: json, version: game.updatedAtUtc }
    setDraft(shown)
    setSavedJson(json)
    setVersion(game.updatedAtUtc)
    setConflict(null)
    setFailedJson(null)
    const keep = chosen.current
    setActiveId((current) => nextActive(current, keep, shown.participants))
  }

  /** Übernimmt den Stand des Servers; ungespeicherte Änderungen gehen verloren. */
  const adopt = (game: Game) => {
    rebase(game, toDraft(game))
    setHistory([])
  }

  /**
   * Ein anderes Gerät hat das Spiel geändert (neuer Stand `game`). Eigene, noch nicht gespeicherte Änderungen werden
   * damit zusammengeführt; nur wenn beide dieselbe Stelle verschieden geändert haben, entscheidet der Nutzer.
   */
  const receive = (game: Game) => {
    const current = latest.current
    const merged = mergeDrafts(JSON.parse(current.savedJson) as Draft, current.draft, toDraft(game))
    if (!merged) {
      setConflict(game)
      return
    }
    rebase(game, merged)
    // Rückgängig bleibt bei den eigenen Würfen, soweit es die Spieler noch gibt
    setHistory((h) => h.filter((id) => merged.participants.some((p) => p.playerId === id)))
  }

  /**
   * Holt das Spiel nach einer Änderung auf einem anderen Gerät. Ein älterer Stand als der bekannte (Antworten, die sich
   * überholt haben, oder das eigene Speichern war schneller) wird übergangen. Läuft gerade ein Speichern, folgt das
   * Nachladen danach.
   */
  const refresh = async () => {
    if (gameId === undefined) return
    if (saveInFlight.current) {
      refreshAfterSave.current = true
      return
    }
    try {
      const game = await api.games.get(gameId)
      if (saveInFlight.current) {
        refreshAfterSave.current = true
        return
      }
      if (isNewerStamp(game.updatedAtUtc, latest.current.version)) receive(game)
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setGone(true)
    }
  }

  // Bestehendes Spiel laden (die Seite wird je Spiel-ID neu gemountet, siehe App.tsx)
  useEffect(() => {
    if (gameId === undefined) return
    let cancelled = false
    api.games
      .get(gameId)
      .then((game) => {
        if (cancelled) return
        adopt(game)
        setLocked(isFinished(game))
      })
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [gameId])

  // Steht die Live-Verbindung erst nach dem Laden (langsames Netz, Handy wacht auf), einmal abgleichen: Was in der
  // Zwischenzeit auf anderen Geräten geändert wurde, käme sonst erst mit der nächsten Änderung. (Nach einer
  // Unterbrechung meldet liveUpdates zusätzlich ein resync.)
  const liveStatus = useLiveStatus()
  const wasLive = useRef(liveStatus === 'live')
  useEffect(() => {
    const live = liveStatus === 'live'
    if (live && !wasLive.current) {
      void actions.current?.refresh()
      setFailedJson(null) // Verbindung wieder da: Fehlgeschlagenes gleich nachspeichern
    }
    wasLive.current = live
  }, [liveStatus])

  // Vorübergehend fehlgeschlagenes Speichern wiederholen: sofort, wenn der Browser wieder Netz meldet, sonst im Takt.
  useEffect(() => {
    if (failedJson === null || !retryable) return
    const retry = () => setFailedJson(null)
    const timer = setTimeout(retry, SAVE_RETRY_MS)
    window.addEventListener('online', retry)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('online', retry)
    }
  }, [failedJson, retryable])

  // Änderungen anderer Geräte an diesem Spiel übernehmen
  useEffect(() => {
    if (gameId === undefined) return
    return onDataChanged((change) => {
      if (change.source === 'resync') void actions.current?.refresh()
      else if (change.source === 'remote' && change.entity === 'game' && change.id === gameId) {
        if (change.action === 'deleted') setGone(true)
        else if (!change.updatedAtUtc || isNewerStamp(change.updatedAtUtc, latest.current.version)) void actions.current?.refresh()
      }
    })
  }, [gameId])

  // Spieler, die auf anderen Geräten angelegt, umbenannt oder gelöscht wurden. Ein gelöschter Spieler kann in keinem
  // gespeicherten Spiel stehen; war er hier gerade erst hinzugefügt (ohne Würfe), fällt er wieder heraus.
  useDataChanges((change) => {
    if (change.source === 'resync' || (change.source === 'remote' && change.entity === 'player')) players.reload()
    if (change.source === 'remote' && change.entity === 'player' && change.action === 'deleted') {
      setDraft((d) =>
        d.participants.some((p) => p.playerId === change.id && p.rolls.length === 0)
          ? { ...d, participants: d.participants.filter((p) => p.playerId !== change.id) }
          : d,
      )
    }
  })

  // Warnung beim Verlassen mit ungespeicherten Änderungen
  useEffect(() => {
    if (!dirty) return
    const handler = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])

  const updateRolls = (playerId: number, change: (rolls: number[]) => number[]) =>
    setDraft((d) => ({
      ...d,
      participants: d.participants.map((p) => (p.playerId === playerId ? { ...p, rolls: change(p.rolls) } : p)),
    }))

  const roll = (pins: number) => {
    if (!active || !activeState || activeState.nextRollMax === null) return
    const rolls = [...active.rolls, pins]
    const after = scoreGame(rolls)
    updateRolls(active.playerId, () => rolls)
    setHistory((h) => [...h, active.playerId])
    setNotice(null)

    // Nach einem abgeschlossenen Frame zum Spieler wechseln, der laut den Würfen dran ist (wie auf anderen Geräten).
    const frameFinished = after.isComplete || after.currentFrame > activeState.currentFrame
    if (autoAdvance && frameFinished) {
      const next = whoseTurn(draft.participants.map((p) => (p.playerId === active.playerId ? { ...p, rolls } : p)))
      if (next !== null) {
        setActiveId(next)
        chosen.current = false
      }
    }
  }

  // Wessen Wurf Rückgängig zurücknimmt: der zuletzt eingetragene, sonst der des aktiven Spielers.
  const undoTarget = (() => {
    const last = history.at(-1)
    const fromHistory = draft.participants.find((p) => p.playerId === last && p.rolls.length > 0)
    return fromHistory ?? (active && active.rolls.length > 0 ? active : null)
  })()

  const undo = () => {
    if (!undoTarget) return
    updateRolls(undoTarget.playerId, (rolls) => rolls.slice(0, -1))
    setHistory((h) => (h.at(-1) === undoTarget.playerId ? h.slice(0, -1) : []))
    setActiveId(undoTarget.playerId)
    chosen.current = true
    setNotice(null)
  }

  // Wer einen Spielzettel selbst anklickt, will diesen Spieler korrigieren:
  // Rückgängig wirkt danach auf ihn statt auf den zuletzt eingetragenen Wurf.
  const select = (playerId: number) => {
    setActiveId(playerId)
    chosen.current = true
    setHistory([])
  }

  /** Wer von `toAdd` noch nicht im Spiel ist (ohne Doppelte) */
  const notYetIn = (toAdd: { id: number; name: string }[]) =>
    toAdd.filter((x, i) => !draft.participants.some((p) => p.playerId === x.id) && toAdd.findIndex((y) => y.id === x.id) === i)
  /** Um so viele Frames läge zurück, wer jetzt dazukommt und reihum mitspielt (0: Spiel hat noch nicht begonnen) */
  const behindOnJoin = framesBehindOnJoin(turnPlayers(draft.participants))

  /** Läuft das Spiel schon, erst fragen, wie die Neuen einsteigen; sonst gleich hinzufügen. */
  const requestAdd = (toAdd: { id: number; name: string }[]) => {
    const fresh = notYetIn(toAdd)
    if (fresh.length === 0) return
    if (behindOnJoin > 0) setJoining(fresh)
    else addPlayers(fresh, 0)
  }

  // Rückfrage offen, aber ein anderes Gerät hat dieselben Spieler inzwischen hinzugefügt: Wer schon dabei ist, fällt
  // aus der Rückfrage heraus; bleibt niemand übrig, schließt sie.
  // (Beim Rendern zurückgesetzt, nicht in einem Effekt: Sonst käme sie wieder, sobald jemand den Spieler entfernt.)
  const joiningFresh = joining ? notYetIn(joining) : []
  if (joining !== null && joiningFresh.length === 0) setJoining(null)

  /** `framesBehind`: reihum mitspielen, so viele Frames hinter den anderen (0: fehlende Frames sofort nachholen) */
  const addPlayers = (toAdd: { id: number; name: string }[], framesBehind: number) => {
    const fresh = notYetIn(toAdd)
    if (fresh.length === 0) return
    const participants = [...draft.participants, ...fresh.map((x) => ({ playerId: x.id, name: x.name, rolls: [], framesBehind }))]
    setDraft((d) => ({ ...d, participants }))
    // Am Zug ist danach, wer laut den Würfen dran ist – wie auf den anderen Geräten, die das neue Spiel empfangen (ein
    // neuer Spieler ohne Würfe ist dran, bis er aufgeholt hat, oder spielt reihum mit). Ein hier selbst gewählter Spieler bleibt ausgewählt.
    if (!chosen.current || activeId === null) setActiveId(whoseTurn(participants) ?? participants[0].playerId)
  }

  const removePlayer = (playerId: number) => {
    const participant = draft.participants.find((p) => p.playerId === playerId)
    if (participant && participant.rolls.length > 0 && !confirm(`${participant.name} mit allen Würfen aus dem Spiel entfernen?`)) return
    const rest = draft.participants.filter((p) => p.playerId !== playerId)
    setDraft((d) => ({ ...d, participants: rest }))
    setHistory((h) => h.filter((id) => id !== playerId))
    if (activeId === playerId) {
      setActiveId(whoseTurn(rest) ?? rest[0]?.playerId ?? null)
      chosen.current = false
    }
  }

  /**
   * Speichert den Entwurf.
   * - `auto`: automatisches Speichern. Der Entwurf bleibt, wie er ist; was während des Speicherns eingegeben wurde,
   *   bleibt ungespeichert und wird danach nachgespeichert.
   * - `basedOn`: Stand, auf dem der Entwurf beruht (eigene Fassung trotz Konflikt speichern)
   */
  const save = async ({ auto = false, basedOn = version }: { auto?: boolean; basedOn?: string | null } = {}) => {
    if (saveInFlight.current) return
    saveInFlight.current = true
    setSaving(true)
    setError(null)
    const sent = draft
    const sentJson = JSON.stringify(sent)
    try {
      const request = {
        playedOn: sent.playedOn,
        location: sent.location.trim() || null,
        notes: sent.notes.trim() || null,
        entries: sent.participants.map((p) => ({ playerId: p.playerId, rolls: p.rolls, framesBehind: p.framesBehind })),
        expectedUpdatedAtUtc: gameId === undefined ? null : basedOn,
      }
      const saved = gameId === undefined ? await api.games.create(request) : await api.games.update(gameId, request)
      const unchangedSince = JSON.stringify(latest.current.draft) === sentJson
      // Von Hand gespeichert und nichts weiter eingegeben: den bereinigten Stand des Servers zeigen (z. B. ohne
      // Leerzeichen am Ende). Beim automatischen Speichern nicht – das würde mitten ins Tippen fahren.
      const shown = !auto && unchangedSince ? toDraft(saved) : sent
      const shownJson = JSON.stringify(shown)
      latest.current = { ...latest.current, savedJson: shownJson, version: saved.updatedAtUtc }
      if (shown !== sent) setDraft(shown)
      setSavedJson(shownJson)
      setVersion(saved.updatedAtUtc)
      setConflict(null)
      setFailedJson(null)
      if (!auto) setHistory([])
      setNotice('Gespeichert.')
      if (gameId === undefined) navigate(`/games/${saved.id}`)
    } catch (e) {
      // Inzwischen anderweitig geändert: zusammenführen, das automatische Speichern versucht es dann erneut.
      if (e instanceof ApiError && e.status === 409 && isGame(e.body)) receive(e.body)
      else if (e instanceof ApiError && e.status === 404 && gameId !== undefined) setGone(true)
      else {
        setError(e instanceof ApiError || e instanceof Error ? e.message : String(e))
        if (auto) {
          setFailedJson(sentJson)
          // Kein Netz (ApiError mit Status 0), Server nicht erreichbar oder Serverfehler gehen vorüber, abgelehnte
          // Anfragen (4xx) nicht.
          setRetryable(!(e instanceof ApiError) || e.status === 0 || e.status >= 500)
        }
        // Server nicht erreichbar (auch über einen Proxy): Die Live-Verbindung ist dann wohl ebenso tot.
        if (!(e instanceof ApiError) || [0, 502, 503, 504].includes(e.status)) liveConnectionSuspect()
      }
    } finally {
      saveInFlight.current = false
      setSaving(false)
      if (refreshAfterSave.current) {
        refreshAfterSave.current = false
        void refresh()
      }
    }
  }

  useLayoutEffect(() => {
    actions.current = { save, refresh }
  })

  const remove = async () => {
    if (gameId === undefined || !confirm('Dieses Spiel wirklich löschen?')) return
    try {
      await api.games.remove(gameId)
      removed.current = true
      setGone(true)
      navigate('/games')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  // Von Hand gespeichert wird nur ein neues Spiel (das legt es an); bestehende speichern sich selbst.
  const canCreate = gameId === undefined && !saving && draft.participants.length > 0 && !hasInvalid

  // Tastatureingabe für den aktiven Spieler
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (canCreate) void save()
        return
      }
      const target = e.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      // Solange die Rückfrage beim Hinzufügen offen ist, keine Würfe per Tastatur
      if (joiningFresh.length > 0) return
      if (e.ctrlKey || e.metaKey || e.altKey || locked || !activeState) return
      if (e.key === 'Backspace') {
        e.preventDefault()
        undo()
        return
      }
      const pins = inputToPins(e.key, activeState)
      if (pins !== null) {
        e.preventDefault()
        roll(pins)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Bestehende Spiele werden automatisch gespeichert – außer bei einem Konflikt, bis der geklärt ist.
  const canAutoSave =
    gameId !== undefined && !loading && !gone && !conflict && draft.participants.length > 0 && !hasInvalid && JSON.stringify(draft) !== failedJson

  useEffect(() => {
    if (!canAutoSave || !dirty || saving) return
    const timer = setTimeout(() => void actions.current?.save({ auto: true }), AUTOSAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [canAutoSave, dirty, saving, draft])

  // Beim Verlassen der Seite oder wenn das Handy gesperrt wird: sofort speichern, nicht erst nach der Wartezeit.
  const flush = useRef<() => void>(() => {})
  useLayoutEffect(() => {
    flush.current = () => {
      if (canAutoSave && dirty && !saveInFlight.current && !removed.current) void save({ auto: true })
    }
  })
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && flush.current()
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      flush.current()
    }
  }, [])

  if (loading) return <p className="muted">Lade Spiel …</p>

  const available = (players.data ?? []).filter((p) => !draft.participants.some((x) => x.playerId === p.id))
  // Aktuelle Namen (auf einem anderen Gerät umbenannt), sonst die aus dem Spiel
  const nameOf = (p: Participant) => players.data?.find((x) => x.id === p.playerId)?.name ?? p.name
  const locations = suggestions.data?.locations ?? []
  // Aufstellung des letzten Spiels, nur Spieler, die es noch gibt
  const lastLineup = (suggestions.data?.lastLineup ?? []).filter((e) => (players.data ?? []).some((p) => p.id === e.id))

  return (
    <section className="stack">
      <div className="page-header">
        <h1>{gameId === undefined ? 'Neues Spiel' : locked ? 'Spielzettel' : 'Spiel bearbeiten'}</h1>
        <div className="row">
          {locked && <span className="chip chip--done">Abgeschlossen</span>}
          {dirty && canAutoSave && <span className="chip chip--live">Wird gespeichert …</span>}
          {dirty && !canAutoSave && <span className="chip chip--warn">Ungespeichert</span>}
          {notice && !dirty && <span className="chip chip--done">{notice}</span>}
          {gameId !== undefined && (
            <button type="button" className="button button--danger" onClick={remove}>
              Löschen
            </button>
          )}
          {locked && (
            <button type="button" className="button button--primary" onClick={() => setLocked(false)} disabled={gone} title="Würfe, Spieler und Angaben korrigieren">
              Bearbeiten
            </button>
          )}
          {gameId === undefined && (
            <button
              type="button"
              className="button button--primary"
              onClick={() => void save()}
              disabled={!canCreate}
              title="Spiel anlegen (Strg+S) – danach wird jede Eingabe automatisch gespeichert"
            >
              {saving ? 'Lege an …' : 'Spiel anlegen'}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="alert stack">
          <span>{error}</span>
          {failedJson !== null && (
            <div className="row row--wrap">
              <button type="button" className="button" onClick={() => void save({ auto: true })} disabled={saving}>
                Erneut speichern
              </button>
            </div>
          )}
        </div>
      )}
      {gone && (
        <div className="alert stack">
          <span>Dieses Spiel wurde auf einem anderen Gerät gelöscht. Änderungen werden nicht mehr gespeichert.</span>
          <div className="row row--wrap">
            <button type="button" className="button" onClick={() => navigate('/games')}>
              Zur Spieleliste
            </button>
          </div>
        </div>
      )}
      {conflict && !gone && (
        <div className="alert stack">
          <span>
            Dieses Spiel wurde gleichzeitig auf einem anderen Gerät an derselben Stelle geändert (etwa die Würfe
            desselben Spielers oder die Notizen). Deine Änderungen daran sind noch nicht gespeichert.
          </span>
          <div className="row row--wrap">
            <button type="button" className="button" onClick={() => adopt(conflict)} disabled={saving}>
              Stand vom anderen Gerät laden
            </button>
            <button type="button" className="button button--danger" onClick={() => void save({ basedOn: conflict.updatedAtUtc })} disabled={saving}>
              Meine Fassung trotzdem speichern
            </button>
          </div>
        </div>
      )}

      <div className="card form-grid">
        <label>
          Datum
          <input type="date" value={draft.playedOn} required readOnly={locked} onChange={(e) => setDraft({ ...draft, playedOn: e.target.value })} />
        </label>
        <label>
          Ort / Bahn
          <input
            type="text"
            value={draft.location}
            maxLength={200}
            placeholder="z. B. Bowlingcenter, Bahn 7"
            list="known-locations"
            readOnly={locked}
            onChange={(e) => setDraft({ ...draft, location: e.target.value })}
          />
        </label>
        <datalist id="known-locations">
          {locations.map((l) => (
            <option key={l} value={l} />
          ))}
        </datalist>
        <label className="form-grid__wide">
          Notizen
          <textarea value={draft.notes} rows={2} maxLength={2000} readOnly={locked} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
        </label>
      </div>

      {!locked && (
        <AddParticipant
          available={available}
          lastLineup={draft.participants.length === 0 ? lastLineup : []}
          onAdd={requestAdd}
          onCreated={() => players.reload()}
        />
      )}
      {!locked && joiningFresh.length > 0 && (
        <JoinDialog
          names={joiningFresh.map((p) => p.name)}
          framesBehind={behindOnJoin}
          onClose={(choice) => {
            // Der Versatz gilt ab dem Stand beim Bestätigen (auch mit Würfen, die andere Geräte inzwischen eingetragen haben).
            if (choice) addPlayers(joiningFresh, choice === 'rotate' ? behindOnJoin : 0)
            setJoining(null)
          }}
        />
      )}

      {draft.participants.length === 0 ? (
        <div className="empty">Füge mindestens einen Spieler hinzu, um Würfe einzutragen.</div>
      ) : (
        <div className="editor">
          <div className="sheets">
            {draft.participants.map((p) => (
              <ScoreSheet
                key={p.playerId}
                name={nameOf(p)}
                state={states.get(p.playerId)!}
                active={!locked && p.playerId === activeId}
                note={lateNote(p)}
                onSelect={locked ? undefined : () => select(p.playerId)}
                onRemove={locked ? undefined : () => removePlayer(p.playerId)}
                highlights={highlights.data?.events.filter((h) => h.playerId === p.playerId)}
                definitions={highlights.data?.definitions}
              />
            ))}
            {gameId !== undefined && highlights.data && <MilestoneLegend definitions={highlights.data.definitions} />}
          </div>
          {!locked && active && activeState && (
            <aside className="editor__side">
              <PinPad
                state={activeState}
                playerName={nameOf(active)}
                onRoll={roll}
                onUndo={undo}
                canUndo={undoTarget !== null}
                undoLabel={undoTarget && undoTarget.playerId !== active.playerId ? nameOf(undoTarget) : undefined}
              />
              <label className="checkbox">
                <input type="checkbox" checked={autoAdvance} onChange={(e) => setAutoAdvance(e.target.checked)} />
                Nach jedem Frame automatisch zum nächsten Spieler
              </label>
            </aside>
          )}
        </div>
      )}
    </section>
  )
}

interface AddParticipantProps {
  available: Player[]
  /** Aufstellung des letzten Spiels zum Übernehmen mit einem Klick (leer = nicht anbieten) */
  lastLineup: { id: number; name: string }[]
  /** Spieler hinzufügen (bei einem laufenden Spiel fragt der Editor erst, wie sie einsteigen) */
  onAdd: (players: { id: number; name: string }[]) => void
  onCreated: () => void
}

/** Bis zu so vielen Teams je eine Schaltfläche, darüber eine Auswahlliste */
const MAX_TEAM_BUTTONS = 6

function AddParticipant({ available, lastLineup, onAdd, onCreated }: AddParticipantProps) {
  const [newName, setNewName] = useState('')
  const [error, setError] = useState<string | null>(null)

  // Teams, von denen noch mindestens zwei Spieler fehlen: ganzes Team mit einem Klick
  const teams = [...new Map(available.filter((p) => p.teamId !== null).map((p) => [p.teamId!, p.teamName ?? 'Team'])).entries()]
    .map(([id, name]) => ({ id, name, members: available.filter((p) => p.teamId === id) }))
    .filter((t) => t.members.length > 1)
  // Bei vielen Spielern die zuletzt aktiven zuerst: Die gekürzte Auswahl zeigt nur die ersten.
  const choices = useMemo(
    () =>
      available.length < SEARCH_FROM
        ? available
        : [...available].sort((a, b) => (b.lastPlayedOn ?? '').localeCompare(a.lastPlayedOn ?? '') || b.gamesPlayed - a.gamesPlayed),
    [available],
  )

  const create = async () => {
    const name = newName.trim()
    if (!name) return
    try {
      const player = await api.players.create(name)
      setNewName('')
      setError(null)
      onCreated()
      onAdd([player])
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="card stack stack--tight">
      {(lastLineup.length > 0 || teams.length > 0) && (
        <div className="row row--wrap">
          {lastLineup.length > 0 && (
            <button
              type="button"
              className="button button--primary"
              onClick={() => onAdd(lastLineup)}
              title={lastLineup.map((p) => p.name).join(', ')}
            >
              Aufstellung vom letzten Spiel ({lastLineup.length})
            </button>
          )}
          {teams.length <= MAX_TEAM_BUTTONS ? (
            teams.map((t) => (
              <button key={t.id} type="button" className="button" onClick={() => onAdd(t.members)} title={t.members.map((p) => p.name).join(', ')}>
                + Team {t.name} ({t.members.length})
              </button>
            ))
          ) : (
            // Bei vielen Teams eine Auswahl statt einer Wand aus Schaltflächen; die Wahl fügt das Team sofort hinzu.
            <select
              aria-label="Ganzes Team hinzufügen"
              value=""
              onChange={(e) => {
                const team = teams.find((t) => t.id === Number(e.target.value))
                if (team) onAdd(team.members)
              }}
            >
              <option value="">+ Ganzes Team hinzufügen …</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  Team {t.name} ({t.members.length})
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      {available.length > 0 && (
        <PlayerFilter items={choices} name={(p) => p.name} label="Spieler suchen" onPick={(p) => onAdd([p])}>
          {(visible) => (
            <div className="player-picker" role="group" aria-label="Spieler hinzufügen">
              {visible.map((p) => (
                <button key={p.id} type="button" className="player-picker__item" onClick={() => onAdd([p])} title={`${p.name} hinzufügen`}>
                  + {p.name}
                </button>
              ))}
            </div>
          )}
        </PlayerFilter>
      )}
      <form
        className="row row--wrap"
        onSubmit={(e) => {
          e.preventDefault()
          void create()
        }}
      >
        <input type="text" value={newName} maxLength={100} aria-label="Neuer Spieler" placeholder="Neuer Spieler" onChange={(e) => setNewName(e.target.value)} />
        <button type="submit" className="button" disabled={!newName.trim()}>
          Anlegen &amp; hinzufügen
        </button>
        {error && <span className="error-text">{error}</span>}
      </form>
    </div>
  )
}
