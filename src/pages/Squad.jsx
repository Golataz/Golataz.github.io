import { useCallback, useEffect, useState } from 'react'
import { supabaseConfigured } from '../lib/supabase.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { deletePlayer, friendlyError, listPlayers, savePlayer } from '../lib/players.js'
import { GROUPS, positionIndex, positionInfo } from '../lib/positions.js'
import PlayerCard from '../components/PlayerCard.jsx'
import PlayerForm from '../components/PlayerForm.jsx'

export default function Squad() {
  const { hasAnyRole } = useAuth()
  // Nur Admin und Trainer sehen die Bearbeiten-Knöpfe. Die echte Absicherung macht die Datenbank (RLS).
  const canEdit = hasAnyRole(['admin', 'trainer'])

  const [players, setPlayers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState(null) // null = zu, 'new' = neuer Spieler, sonst der Spieler

  const load = useCallback(async () => {
    if (!supabaseConfigured) {
      setLoading(false)
      return
    }
    try {
      setPlayers(await listPlayers())
      setError('')
    } catch (e) {
      setError('Der Kader konnte nicht geladen werden: ' + e.message)
    }
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  async function handleSave(values) {
    const isNew = editing === 'new'
    try {
      await savePlayer(isNew ? null : editing, values)
    } catch (e) {
      await load() // Falls der Spieler schon gespeichert wurde, aber das Foto nicht
      throw e
    }
    await load()
    setEditing(null)
    setNotice(isNew ? 'Spieler hinzugefügt.' : 'Änderungen gespeichert.')
  }

  async function handleDelete(player) {
    if (!window.confirm(`„${player.name}“ wirklich aus dem Kader löschen? Das kann nicht rückgängig gemacht werden.`)) return
    setNotice('')
    try {
      await deletePlayer(player)
      setNotice('Spieler gelöscht.')
    } catch (e) {
      setError(friendlyError(e))
    }
    await load()
  }

  if (loading) return <p className="card">Lade Kader …</p>

  // Nach Abschnitt (Tor, Abwehr …) gruppieren und darin nach Position und Nummer sortieren
  const sections = GROUPS.map((group) => ({
    group,
    players: players
      .filter((p) => positionInfo(p.player_position)?.group === group)
      .sort((a, b) => positionIndex(a.player_position) - positionIndex(b.player_position) || a.jersey_number - b.jersey_number),
  })).filter((s) => s.players.length > 0)

  return (
    <section>
      <div className="page-head">
        <div>
          <h2>Kader</h2>
          <p className="muted">{players.length === 1 ? '1 Spieler' : `${players.length} Spieler`}</p>
        </div>
        {canEdit && (
          <button className="btn" onClick={() => { setNotice(''); setEditing('new') }}>＋ Spieler hinzufügen</button>
        )}
      </div>

      {error && <p className="notice error">{error}</p>}
      {notice && <p className="notice ok">{notice}</p>}

      {!supabaseConfigured && <p className="card">Supabase ist nicht verbunden, deshalb kann der Kader nicht geladen werden.</p>}

      {supabaseConfigured && !error && players.length === 0 && (
        <p className="card">
          Noch keine Spieler im Kader.
          {canEdit ? ' Lege mit „Spieler hinzufügen“ den ersten an.' : ''}
        </p>
      )}

      {sections.map((s) => (
        <div key={s.group} className="squad-group">
          <h3 className="group-title">{s.group}</h3>
          <div className="player-grid">
            {s.players.map((p) => (
              <PlayerCard
                key={p.id}
                player={p}
                canEdit={canEdit}
                onEdit={(pl) => { setNotice(''); setEditing(pl) }}
                onDelete={handleDelete}
              />
            ))}
          </div>
        </div>
      ))}

      {editing && (
        <PlayerForm
          player={editing === 'new' ? null : editing}
          onSave={handleSave}
          onCancel={() => setEditing(null)}
        />
      )}
    </section>
  )
}
