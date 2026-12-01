import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabaseConfigured } from '../lib/supabase.js'
import { listPlayers } from '../lib/players.js'
import { computePlayerStats, computeTeamStats, loadStatsData } from '../lib/stats.js'
import ClubBaselineForm from '../components/ClubBaselineForm.jsx'
import PlayerBaselineTable from '../components/PlayerBaselineTable.jsx'
import EaSyncPanel from '../components/EaSyncPanel.jsx'

// Verwaltung der Gesamtwerte und der EA-Verbindung. Nur für Admins (Route ist mit RequireRole geschützt,
// das Speichern in der Datenbank zusätzlich per RLS).
export default function StatsAdmin() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [version, setVersion] = useState(0) // zwingt die Formulare nach dem Speichern zum Neuaufbau mit den frischen Werten

  const load = useCallback(async () => {
    try {
      const [players, stats] = await Promise.all([listPlayers(), loadStatsData()])
      setData({ players, ...stats })
      setError('')
      setVersion((v) => v + 1)
    } catch (err) {
      setError('Die Daten konnten nicht geladen werden: ' + err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!supabaseConfigured) { setLoading(false); return }
    load()
  }, [load])

  const team = useMemo(() => (data ? computeTeamStats(data.matches, data.clubBaseline) : null), [data])
  const rows = useMemo(() => (data ? computePlayerStats(data.players, data.matches, data.stats, data.playerBaselines) : []), [data])

  if (!supabaseConfigured) return <p className="card">Supabase ist nicht verbunden.</p>
  if (loading) return <p className="card">Lade …</p>

  return (
    <section>
      <p><Link to="/statistik" className="back-link">← Zu den Statistiken</Link></p>
      <div className="page-head">
        <div>
          <h2>Statistik-Verwaltung</h2>
          <p className="muted">Gesamtwerte des Vereins und der Spieler pflegen und die Verbindung zu EA Pro Clubs einrichten. Nur für Admins.</p>
        </div>
      </div>
      {error && <p className="notice error">{error}</p>}

      <div className="admin-stack">
        {data && <ClubBaselineForm key={'club' + version} baseline={data.clubBaseline} team={team} onSaved={load} />}
        {data && <PlayerBaselineTable key={'players' + version} rows={rows} onSaved={load} />}
        <EaSyncPanel onChanged={load} />
      </div>
    </section>
  )
}
