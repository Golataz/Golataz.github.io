import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { DndContext, DragOverlay, MouseSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core'
import { supabaseConfigured } from '../lib/supabase.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { listPlayers } from '../lib/players.js'
import { loadLineup, saveLineup } from '../lib/lineup.js'
import { DEFAULT_FORMATION, FORMATION_KEYS, SLOT_COUNT } from '../lib/formations.js'
import Pitch from '../components/Pitch.jsx'
import Bench from '../components/Bench.jsx'
import { PlayerFace } from '../components/PlayerChip.jsx'

const emptyAssignment = () => Array(SLOT_COUNT).fill(null)

export default function Lineup() {
  const { hasAnyRole } = useAuth()
  // Nur Admin und Trainer sehen Bedienelemente. Die echte Absicherung macht die Datenbank (RLS + Funktion save_lineup).
  const canEdit = hasAnyRole(['admin', 'trainer'])

  const [players, setPlayers] = useState([])
  const [saved, setSaved] = useState(null) // zuletzt gespeicherter Stand: { formation, version, assignment }
  const [formation, setFormation] = useState(DEFAULT_FORMATION)
  const [assignment, setAssignment] = useState(emptyAssignment)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [conflict, setConflict] = useState(false)
  const [activeId, setActiveId] = useState(null)

  // Maus: ziehen nach 6 Pixeln Bewegung. Touch: erst nach kurzem Gedrückthalten,
  // damit das normale Scrollen auf dem Handy weiter funktioniert.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } })
  )

  const load = useCallback(async () => {
    if (!supabaseConfigured) {
      setLoading(false)
      return
    }
    try {
      const [pl, lineup] = await Promise.all([listPlayers(), loadLineup()])
      const ids = new Set(pl.map((p) => p.id))
      const arr = emptyAssignment()
      lineup.entries.forEach((e) => {
        if (e.slot >= 0 && e.slot < SLOT_COUNT && ids.has(e.player_id)) arr[e.slot] = e.player_id
      })
      setPlayers(pl)
      setSaved({ formation: lineup.formation, version: lineup.version, assignment: arr })
      setFormation(lineup.formation)
      setAssignment(arr)
      setError('')
      setConflict(false)
    } catch (e) {
      setError('Die Aufstellung konnte nicht geladen werden: ' + e.message)
    }
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  const dirty =
    saved !== null && (formation !== saved.formation || assignment.some((v, i) => v !== saved.assignment[i]))

  // Warnung, falls jemand mit ungespeicherten Änderungen die Seite schließt
  useEffect(() => {
    if (!dirty) return
    const warn = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const playersById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players])
  const benchPlayers = useMemo(
    () => players.filter((p) => !assignment.includes(p.id)).sort((a, b) => a.jersey_number - b.jersey_number),
    [players, assignment]
  )
  const activePlayer = activeId ? playersById.get(activeId.replace('player:', '')) : null

  function handleDragEnd({ active, over }) {
    setActiveId(null)
    if (!over || !canEdit) return
    const playerId = String(active.id).replace('player:', '')
    const target = String(over.id)
    setNotice('')

    setAssignment((prev) => {
      const next = [...prev]
      const from = next.indexOf(playerId)

      if (target === 'bench') {
        // Auf die Bank: aus der Startelf nehmen (von der Bank auf die Bank ändert nichts)
        if (from < 0) return prev
        next[from] = null
        return next
      }

      if (target.startsWith('slot:')) {
        const to = Number(target.slice(5))
        if (from === to) return prev
        const displaced = next[to]
        next[to] = playerId
        // Kam der Spieler aus der Startelf, tauschen beide die Plätze.
        // Kam er von der Bank, geht der bisherige Spieler auf die Bank.
        if (from >= 0) next[from] = displaced
        return next
      }
      return prev
    })
  }

  function removeFromSlot(index) {
    setNotice('')
    setAssignment((prev) => prev.map((v, i) => (i === index ? null : v)))
  }

  function discard() {
    setFormation(saved.formation)
    setAssignment([...saved.assignment])
    setNotice('')
    setError('')
  }

  async function handleSave() {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const entries = assignment.map((playerId, slot) => (playerId ? { slot, player_id: playerId } : null)).filter(Boolean)
      const version = await saveLineup(saved.version, formation, entries)
      setSaved({ formation, version, assignment: [...assignment] })
      setNotice('Aufstellung gespeichert.')
    } catch (e) {
      if (e.conflict) setConflict(true)
      else setError(e.message)
    }
    setBusy(false)
  }

  if (loading) return <p className="card">Lade Aufstellung …</p>

  if (!supabaseConfigured) {
    return <p className="card">Supabase ist nicht verbunden, deshalb kann die Aufstellung nicht geladen werden.</p>
  }

  return (
    <section>
      <div className="page-head">
        <div>
          <h2>Aufstellung</h2>
          <p className="muted">
            {canEdit
              ? 'Ziehe Spieler auf das Feld oder auf die Ersatzbank. Zum Übernehmen speichern.'
              : 'Die aktuelle Startelf von Alle Lieben Tom.'}
          </p>
        </div>
      </div>

      {error && <p className="notice error">{error}</p>}
      {notice && <p className="notice ok">{notice}</p>}
      {conflict && (
        <div className="notice warn conflict">
          Ein anderer Trainer hat die Aufstellung inzwischen geändert. Deine Änderungen wurden nicht gespeichert.{' '}
          <button className="link" onClick={load}>Aktuellen Stand laden</button>
        </div>
      )}

      <div className="formation-bar" role="group" aria-label="Formation">
        {FORMATION_KEYS.map((f) => (
          <button
            key={f}
            className={'chip ' + (f === formation ? 'on' : '')}
            disabled={!canEdit}
            onClick={() => { setFormation(f); setNotice('') }}
          >
            {f}
          </button>
        ))}
      </div>

      {players.length === 0 ? (
        <p className="card">
          Im Kader sind noch keine Spieler. Lege sie zuerst auf der <Link to="/kader">Kaderseite</Link> an.
        </p>
      ) : (
        <DndContext
          sensors={sensors}
          onDragStart={({ active }) => setActiveId(String(active.id))}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setActiveId(null)}
        >
          <div className="lineup-layout">
            <Pitch
              formation={formation}
              assignment={assignment}
              playersById={playersById}
              canEdit={canEdit}
              onRemove={removeFromSlot}
            />
            <Bench players={benchPlayers} canEdit={canEdit} />
          </div>

          <DragOverlay>{activePlayer ? <PlayerFace player={activePlayer} variant="overlay" /> : null}</DragOverlay>
        </DndContext>
      )}

      {canEdit && saved && (
        <div className="save-bar">
          <span className="muted">{dirty ? 'Ungespeicherte Änderungen' : 'Alles gespeichert'}</span>
          <button className="btn secondary small" onClick={discard} disabled={!dirty || busy}>Verwerfen</button>
          <button className="btn" onClick={handleSave} disabled={!dirty || busy}>
            {busy ? 'Speichere …' : 'Aufstellung speichern'}
          </button>
        </div>
      )}
    </section>
  )
}
