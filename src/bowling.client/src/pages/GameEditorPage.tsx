import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { PinPad } from '../components/PinPad.tsx'
import { MilestoneLegend } from '../components/MilestoneLegend.tsx'
import { PlayerFilter } from '../components/PlayerFilter.tsx'
import { ScoreSheet } from '../components/ScoreSheet.tsx'
import { api, ApiError, onDataChanged } from '../lib/api.ts'
import { today } from '../lib/format.ts'
import { navigate } from '../lib/router.ts'
import { SEARCH_FROM } from '../lib/playerSearch.ts'
import { inputToPins, scoreGame } from '../lib/scoring.ts'
import type { Game, Player } from '../lib/types.ts'
import { useAsync } from '../lib/useAsync.ts'

interface Props {
  /** Bestehendes Spiel bearbeiten; ohne ID wird ein neues Spiel angelegt. */
  gameId?: number
}

interface Participant {
  playerId: number
  name: string
  rolls: number[]
}

interface Draft {
  playedOn: string
  location: string
  notes: string
  participants: Participant[]
}

const emptyDraft = (): Draft => ({ playedOn: today(), location: '', notes: '', participants: [] })

function toDraft(game: Game): Draft {
  return {
    playedOn: game.playedOn,
    location: game.location ?? '',
    notes: game.notes ?? '',
    participants: game.entries.map((e) => ({ playerId: e.playerId, name: e.playerName, rolls: [...e.rolls] })),
  }
}

/** So lange nach der letzten Änderung wird gewartet, bevor ein bestehendes Spiel automatisch gespeichert wird. */
export const AUTOSAVE_DELAY_MS = 700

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
  // Beim Speichern festgestellt: Ein anderes Gerät hat das Spiel inzwischen geändert – das ist dessen Fassung.
  const [conflict, setConflict] = useState<Game | null>(null)
  // Spieler-IDs der zuletzt eingetragenen Würfe: Rückgängig nimmt immer den letzten Wurf zurück,
  // auch wenn danach automatisch zum nächsten Spieler gewechselt wurde.
  const [history, setHistory] = useState<number[]>([])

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
  // Entwurf, dessen automatisches Speichern fehlgeschlagen ist (wird erst nach der nächsten Änderung neu versucht)
  const [failedJson, setFailedJson] = useState<string | null>(null)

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
   * Übernimmt den Stand des Servers; ungespeicherte Änderungen gehen verloren. Mit `keepActive` bleibt der gewählte
   * Spieler aktiv, solange er noch nicht fertig ist (Aktualisierung durch ein anderes Gerät).
   */
  const adopt = (game: Game, keepActive = false) => {
    const loaded = toDraft(game)
    const json = JSON.stringify(loaded)
    latest.current = { draft: loaded, savedJson: json, version: game.updatedAtUtc }
    setDraft(loaded)
    setSavedJson(json)
    setVersion(game.updatedAtUtc)
    setConflict(null)
    setHistory([])
    const firstOpen = loaded.participants.find((p) => !scoreGame(p.rolls).isComplete)?.playerId ?? loaded.participants[0]?.playerId ?? null
    setActiveId((current) => {
      const stays = keepActive && loaded.participants.some((p) => p.playerId === current && !scoreGame(p.rolls).isComplete)
      return stays ? current : firstOpen
    })
  }

  /**
   * Holt das Spiel nach einer Änderung auf einem anderen Gerät. Ohne eigene ungespeicherte Änderungen wird es
   * übernommen, sonst als Konflikt angezeigt. Läuft gerade ein Speichern, folgt das Nachladen danach.
   */
  const refresh = async () => {
    if (gameId === undefined) return
    if (saveInFlight.current) {
      refreshAfterSave.current = true
      return
    }
    try {
      const game = await api.games.get(gameId)
      const current = latest.current
      if (game.updatedAtUtc === current.version) return
      if (saveInFlight.current) {
        refreshAfterSave.current = true
        return
      }
      if (JSON.stringify(current.draft) === current.savedJson) adopt(game, true)
      else setConflict(game)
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

  // Änderungen anderer Geräte an diesem Spiel übernehmen
  useEffect(() => {
    if (gameId === undefined) return
    return onDataChanged((change) => {
      if (change.source === 'resync') void actions.current?.refresh()
      else if (change.source === 'remote' && change.entity === 'game' && change.id === gameId) {
        if (change.action === 'deleted') setGone(true)
        else if (change.updatedAtUtc !== latest.current.version) void actions.current?.refresh()
      }
    })
  }, [gameId])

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

    // Nach einem abgeschlossenen Frame zum nächsten Spieler wechseln, der noch nicht fertig ist.
    const frameFinished = after.isComplete || after.currentFrame > activeState.currentFrame
    if (autoAdvance && frameFinished && draft.participants.length > 1) {
      const index = draft.participants.findIndex((p) => p.playerId === active.playerId)
      for (let step = 1; step <= draft.participants.length; step++) {
        const candidate = draft.participants[(index + step) % draft.participants.length]
        const rollsOf = candidate.playerId === active.playerId ? rolls : candidate.rolls
        if (!scoreGame(rollsOf).isComplete) {
          setActiveId(candidate.playerId)
          return
        }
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
    setNotice(null)
  }

  // Wer einen Spielzettel selbst anklickt, will diesen Spieler korrigieren:
  // Rückgängig wirkt danach auf ihn statt auf den zuletzt eingetragenen Wurf.
  const select = (playerId: number) => {
    setActiveId(playerId)
    setHistory([])
  }

  const addPlayers = (toAdd: { id: number; name: string }[]) => {
    setDraft((d) => {
      const fresh = toAdd.filter(
        (x, i) => !d.participants.some((p) => p.playerId === x.id) && toAdd.findIndex((y) => y.id === x.id) === i,
      )
      return fresh.length === 0
        ? d
        : { ...d, participants: [...d.participants, ...fresh.map((x) => ({ playerId: x.id, name: x.name, rolls: [] }))] }
    })
    if (toAdd.length > 0) setActiveId((id) => id ?? toAdd[0].id)
  }

  const removePlayer = (playerId: number) => {
    const participant = draft.participants.find((p) => p.playerId === playerId)
    if (participant && participant.rolls.length > 0 && !confirm(`${participant.name} mit allen Würfen aus dem Spiel entfernen?`)) return
    const rest = draft.participants.filter((p) => p.playerId !== playerId)
    setDraft((d) => ({ ...d, participants: rest }))
    setHistory((h) => h.filter((id) => id !== playerId))
    if (activeId === playerId) setActiveId(rest[0]?.playerId ?? null)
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
        entries: sent.participants.map((p) => ({ playerId: p.playerId, rolls: p.rolls })),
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
      if (e instanceof ApiError && e.status === 409 && isGame(e.body)) setConflict(e.body)
      else if (e instanceof ApiError && e.status === 404 && gameId !== undefined) setGone(true)
      else {
        setError(e instanceof ApiError || e instanceof Error ? e.message : String(e))
        // Nicht im Takt wiederholen (z. B. Server nicht erreichbar): erst bei der nächsten Eingabe wieder versuchen.
        if (auto) setFailedJson(sentJson)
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

  const canSave = !saving && !gone && draft.participants.length > 0 && !hasInvalid && (dirty || gameId === undefined)

  // Tastatureingabe für den aktiven Spieler
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (canSave) void save()
        return
      }
      const target = e.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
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
          {locked ? (
            <button type="button" className="button button--primary" onClick={() => setLocked(false)} disabled={gone} title="Würfe, Spieler und Angaben korrigieren">
              Bearbeiten
            </button>
          ) : (
            <button
              type="button"
              className="button button--primary"
              onClick={() => void save()}
              disabled={!canSave}
              title={gameId === undefined ? 'Spiel anlegen (Strg+S) – danach wird automatisch gespeichert' : 'Jetzt speichern (Strg+S)'}
            >
              {saving ? 'Speichere …' : 'Speichern'}
            </button>
          )}
        </div>
      </div>

      {error && <div className="alert">{error}</div>}
      {gone && (
        <div className="alert stack">
          <span>Dieses Spiel wurde auf einem anderen Gerät gelöscht. Änderungen werden nicht mehr gespeichert.</span>
          <div className="row">
            <button type="button" className="button" onClick={() => navigate('/games')}>
              Zur Spieleliste
            </button>
          </div>
        </div>
      )}
      {conflict && !gone && (
        <div className="alert stack">
          <span>
            Dieses Spiel wurde inzwischen auf einem anderen Gerät geändert. Deine Änderungen sind noch nicht gespeichert.
          </span>
          <div className="row">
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
          onAdd={addPlayers}
          onCreated={() => players.reload()}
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
                name={p.name}
                state={states.get(p.playerId)!}
                active={!locked && p.playerId === activeId}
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
                playerName={active.name}
                onRoll={roll}
                onUndo={undo}
                canUndo={undoTarget !== null}
                undoLabel={undoTarget && undoTarget.playerId !== active.playerId ? undoTarget.name : undefined}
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
