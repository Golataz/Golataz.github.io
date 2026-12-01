import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabaseConfigured } from '../lib/supabase.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { listMatches } from '../lib/matches.js'
import MatchCard from '../components/MatchCard.jsx'
import SyncStatus from '../components/SyncStatus.jsx'
import { useCrests } from '../lib/crests.js'

export default function Results() {
  const { hasAnyRole } = useAuth()
  const canEdit = hasAnyRole(['admin', 'trainer'])

  const crests = useCrests()
  const [matches, setMatches] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!supabaseConfigured) {
      setLoading(false)
      return
    }
    listMatches()
      .then(setMatches)
      .catch((e) => setError('Die Spiele konnten nicht geladen werden: ' + e.message))
      .finally(() => setLoading(false))
  }, [])

  if (loading) return <p className="card">Lade Spiele …</p>

  // Anstehende Spiele: das nächste zuerst. Gespielte Spiele: das neueste zuerst.
  const upcoming = matches.filter((m) => m.status === 'planned').sort((a, b) => a.played_at.localeCompare(b.played_at))
  const played = matches.filter((m) => m.status === 'completed').sort((a, b) => b.played_at.localeCompare(a.played_at))

  return (
    <section>
      <div className="page-head">
        <div>
          <h2>Ergebnisse</h2>
          <p className="muted">{played.length} gespielt · {upcoming.length} geplant</p>
        </div>
        {canEdit && <Link className="btn" to="/ergebnisse/neu">＋ Spiel hinzufügen</Link>}
      </div>

      <SyncStatus />
      {error && <p className="notice error">{error}</p>}
      {!supabaseConfigured && <p className="card">Supabase ist nicht verbunden, deshalb können die Spiele nicht geladen werden.</p>}

      {supabaseConfigured && !error && matches.length === 0 && (
        <p className="card">Noch keine Spiele eingetragen.{canEdit ? ' Lege mit „Spiel hinzufügen“ das erste an.' : ''}</p>
      )}

      {upcoming.length > 0 && (
        <div className="squad-group">
          <h3 className="group-title">Anstehende Spiele</h3>
          <div className="match-list">
            {upcoming.map((m) => <MatchCard key={m.id} match={m} canEdit={canEdit} crests={{ own: crests.own, opp: crests.byMatch.get(m.id) }} />)}
          </div>
        </div>
      )}

      {played.length > 0 && (
        <div className="squad-group">
          <h3 className="group-title">Gespielte Spiele</h3>
          <div className="match-list">
            {played.map((m) => <MatchCard key={m.id} match={m} canEdit={canEdit} crests={{ own: crests.own, opp: crests.byMatch.get(m.id) }} />)}
          </div>
        </div>
      )}
    </section>
  )
}
