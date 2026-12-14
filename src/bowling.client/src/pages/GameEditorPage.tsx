import { useEffect, useMemo, useState } from 'react'
import { PinPad } from '../components/PinPad.tsx'
import { MilestoneLegend } from '../components/MilestoneLegend.tsx'
import { ScoreSheet } from '../components/ScoreSheet.tsx'
import { api, ApiError } from '../lib/api.ts'
import { today } from '../lib/format.ts'
import { navigate } from '../lib/router.ts'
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

export function GameEditorPage({ gameId }: Props) {
  const players = useAsync(() => api.players.list(), [])
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(emptyDraft()))
  const [loading, setLoading] = useState(gameId !== undefined)
  const [activeId, setActiveId] = useState<number | null>(null)
  const [autoAdvance, setAutoAdvance] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  // Meilensteine und Bestleistungen dieses Spiels (nach jedem Speichern neu geladen).
  // Auch bei neuen Spielen laden: Die Legende braucht die Definitionen immer.
  const highlights = useAsync(
    () =>
      api.records().then((r) => ({
        events: gameId === undefined ? [] : r.events.filter((e) => e.gameId === gameId),
        definitions: r.definitions,
      })),
    [gameId, savedJson],
  )

  // Bestehendes Spiel laden (die Seite wird je Spiel-ID neu gemountet, siehe App.tsx)
  useEffect(() => {
    if (gameId === undefined) return
    let cancelled = false
    api.games
      .get(gameId)
      .then((game) => {
        if (cancelled) return
        const loaded = toDraft(game)
        setDraft(loaded)
        setSavedJson(JSON.stringify(loaded))
        setActiveId(loaded.participants.find((p) => !scoreGame(p.rolls).isComplete)?.playerId ?? loaded.participants[0]?.playerId ?? null)
      })
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [gameId])

  const dirty = JSON.stringify(draft) !== savedJson
  const states = useMemo(() => new Map(draft.participants.map((p) => [p.playerId, scoreGame(p.rolls)])), [draft.participants])
  const active = draft.participants.find((p) => p.playerId === activeId) ?? null
  const activeState = active ? states.get(active.playerId)! : null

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

  const undo = () => {
    if (!active || active.rolls.length === 0) return
    updateRolls(active.playerId, (rolls) => rolls.slice(0, -1))
  }

  // Tastatureingabe für den aktiven Spieler
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if (e.ctrlKey || e.metaKey || e.altKey || !activeState) return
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

  const addPlayer = (player: Player) => {
    setDraft((d) =>
      d.participants.some((p) => p.playerId === player.id)
        ? d
        : { ...d, participants: [...d.participants, { playerId: player.id, name: player.name, rolls: [] }] },
    )
    setActiveId((id) => id ?? player.id)
  }

  const removePlayer = (playerId: number) => {
    const participant = draft.participants.find((p) => p.playerId === playerId)
    if (participant && participant.rolls.length > 0 && !confirm(`${participant.name} mit allen Würfen aus dem Spiel entfernen?`)) return
    const rest = draft.participants.filter((p) => p.playerId !== playerId)
    setDraft((d) => ({ ...d, participants: rest }))
    if (activeId === playerId) setActiveId(rest[0]?.playerId ?? null)
  }

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      const request = {
        playedOn: draft.playedOn,
        location: draft.location.trim() || null,
        notes: draft.notes.trim() || null,
        entries: draft.participants.map((p) => ({ playerId: p.playerId, rolls: p.rolls })),
      }
      const saved = gameId === undefined ? await api.games.create(request) : await api.games.update(gameId, request)
      const savedDraft = toDraft(saved)
      setDraft(savedDraft)
      setSavedJson(JSON.stringify(savedDraft))
      setNotice('Gespeichert.')
      if (gameId === undefined) navigate(`/games/${saved.id}`)
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (gameId === undefined || !confirm('Dieses Spiel wirklich löschen?')) return
    try {
      await api.games.remove(gameId)
      setSavedJson(JSON.stringify(draft))
      navigate('/games')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  if (loading) return <p className="muted">Lade Spiel …</p>

  const available = (players.data ?? []).filter((p) => !draft.participants.some((x) => x.playerId === p.id))
  const hasInvalid = [...states.values()].some((s) => s.error)

  return (
    <section className="stack">
      <div className="page-header">
        <h1>{gameId === undefined ? 'Neues Spiel' : 'Spiel bearbeiten'}</h1>
        <div className="row">
          {dirty && <span className="chip chip--warn">Ungespeichert</span>}
          {notice && !dirty && <span className="chip chip--done">{notice}</span>}
          {gameId !== undefined && (
            <button type="button" className="button button--danger" onClick={remove}>
              Löschen
            </button>
          )}
          <button
            type="button"
            className="button button--primary"
            onClick={save}
            disabled={saving || draft.participants.length === 0 || hasInvalid || (!dirty && gameId !== undefined)}
          >
            {saving ? 'Speichere …' : 'Speichern'}
          </button>
        </div>
      </div>

      {error && <div className="alert">{error}</div>}

      <div className="card form-grid">
        <label>
          Datum
          <input type="date" value={draft.playedOn} required onChange={(e) => setDraft({ ...draft, playedOn: e.target.value })} />
        </label>
        <label>
          Ort / Bahn
          <input
            type="text"
            value={draft.location}
            maxLength={200}
            placeholder="z. B. Bowlingcenter, Bahn 7"
            onChange={(e) => setDraft({ ...draft, location: e.target.value })}
          />
        </label>
        <label className="form-grid__wide">
          Notizen
          <textarea value={draft.notes} rows={2} maxLength={2000} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
        </label>
      </div>

      <AddParticipant available={available} onAdd={addPlayer} onCreated={() => players.reload()} />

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
                active={p.playerId === activeId}
                onSelect={() => setActiveId(p.playerId)}
                onRemove={() => removePlayer(p.playerId)}
                highlights={highlights.data?.events.filter((h) => h.playerId === p.playerId)}
                definitions={highlights.data?.definitions}
              />
            ))}
            {highlights.data && <MilestoneLegend definitions={highlights.data.definitions} />}
          </div>
          {active && activeState && (
            <aside className="editor__side">
              <PinPad state={activeState} playerName={active.name} onRoll={roll} onUndo={undo} canUndo={active.rolls.length > 0} />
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

function AddParticipant({ available, onAdd, onCreated }: { available: Player[]; onAdd: (p: Player) => void; onCreated: () => void }) {
  const [selected, setSelected] = useState('')
  const [newName, setNewName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const create = async () => {
    const name = newName.trim()
    if (!name) return
    try {
      const player = await api.players.create(name)
      setNewName('')
      setError(null)
      onCreated()
      onAdd(player)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="card row row--wrap">
      <div className="row">
        <select value={selected} onChange={(e) => setSelected(e.target.value)} aria-label="Spieler auswählen">
          <option value="">Spieler auswählen …</option>
          {available.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="button"
          disabled={!selected}
          onClick={() => {
            const player = available.find((p) => p.id === Number(selected))
            if (player) onAdd(player)
            setSelected('')
          }}
        >
          Hinzufügen
        </button>
      </div>
      <span className="muted">oder</span>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          void create()
        }}
      >
        <input type="text" value={newName} maxLength={100} placeholder="Neuer Spieler" onChange={(e) => setNewName(e.target.value)} />
        <button type="submit" className="button" disabled={!newName.trim()}>
          Anlegen &amp; hinzufügen
        </button>
      </form>
      {error && <span className="error-text">{error}</span>}
    </div>
  )
}
