import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabaseConfigured } from '../lib/supabase.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { listPlayers } from '../lib/players.js'
import { loadEaSettings } from '../lib/ea.js'
import { OwnLogo } from '../components/Crest.jsx'
import { buildRanking, computePlayerStats, computeTeamStats, formatDiff, formatPercent, loadStatsData } from '../lib/stats.js'

const COLUMNS = [
  { key: 'games', label: 'Einsätze' },
  { key: 'goals', label: 'Tore' },
  { key: 'assists', label: 'Vorlagen' },
  { key: 'yellow', label: 'Gelb', title: 'Gelbe Karten' },
  { key: 'red', label: 'Rot', title: 'Rote Karten' },
  { key: 'fouls', label: 'Fouls' },
  { key: 'motm', label: '⭐', title: 'Spieler des Spiels' },
]

function Tile({ label, value, tone }) {
  return (
    <div className="tile">
      <span className={'tile-value' + (tone ? ' ' + tone : '')}>{value}</span>
      <span className="tile-label">{label}</span>
    </div>
  )
}

function RankList({ title, rows, unitOne, unitMany }) {
  return (
    <div className="card rank-card">
      <h3>{title}</h3>
      {rows.length === 0 ? (
        <p className="muted">Noch keine Daten.</p>
      ) : (
        <ol className="rank-list">
          {rows.map((r) => (
            <li key={r.player.id}>
              <span className="rank-pos">{r.rank}</span>
              <Link to={'/statistik/spieler/' + r.player.id} className="rank-name">{r.player.name}</Link>
              <strong>{r.value} <span className="muted">{r.value === 1 ? unitOne : unitMany}</span></strong>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

export default function Stats() {
  const { hasRole } = useAuth()
  const [data, setData] = useState(null) // { players, matches, stats }
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [sort, setSort] = useState({ key: 'games', dir: 'desc' })
  const [ea, setEa] = useState(null) // EA-Club-Einstellungen (nur für den Link zur Clubseite)

  useEffect(() => {
    if (!supabaseConfigured) {
      setLoading(false)
      return
    }
    Promise.all([listPlayers(), loadStatsData()])
      .then(([players, { matches, stats, clubBaseline, playerBaselines }]) => setData({ players, matches, stats, clubBaseline, playerBaselines }))
      .catch((e) => setError('Die Statistiken konnten nicht geladen werden: ' + e.message))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (!supabaseConfigured) return
    loadEaSettings().then(setEa).catch(() => {}) // der Link ist optional, Fehler sind egal
  }, [])

  const team = useMemo(() => (data ? computeTeamStats(data.matches, data.clubBaseline) : null), [data])
  const rows = useMemo(() => (data ? computePlayerStats(data.players, data.matches, data.stats, data.playerBaselines) : []), [data])

  const sorted = useMemo(() => {
    const factor = sort.dir === 'asc' ? 1 : -1
    return [...rows].sort((a, b) => {
      if (sort.key === 'name') return factor * a.player.name.localeCompare(b.player.name, 'de')
      return factor * (a[sort.key] - b[sort.key]) || a.player.name.localeCompare(b.player.name, 'de')
    })
  }, [rows, sort])

  function changeSort(key) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'desc' ? 'asc' : 'desc' } : { key, dir: key === 'name' ? 'asc' : 'desc' }))
  }
  const arrow = (key) => (sort.key === key ? (sort.dir === 'desc' ? ' ▼' : ' ▲') : '')

  if (loading) return <p className="card">Lade Statistiken …</p>
  if (!supabaseConfigured) return <p className="card">Supabase ist nicht verbunden, deshalb können die Statistiken nicht geladen werden.</p>
  if (error) return <p className="notice error">{error}</p>

  return (
    <section>
      <div className="page-head">
        <div>
          <h2 className="with-crest"><OwnLogo size={34} /> Statistiken</h2>
          <p className="muted">
            {team.manual
              ? `Ausgangswerte (manuell eingetragen) plus ${team.fromMatches.games === 1 ? '1 neues Spiel' : `${team.fromMatches.games} neue Spiele`} seit ${new Date(team.countsFrom).toLocaleDateString('de-DE')}.`
              : `Berechnet aus ${team.games === 1 ? '1 abgeschlossenen Spiel' : `${team.games} abgeschlossenen Spielen`}.`}{' '}
            Geplante Spiele zählen nicht.
          </p>
        </div>
        <div className="page-head-actions">
          {ea?.club_id && (
            <a
              className="btn secondary"
              href={`https://proclubstracker.com/club/${ea.club_id}?platform=${ea.platform}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Club bei Pro Clubs Tracker ↗
            </a>
          )}
          {hasRole('admin') && <Link className="btn secondary" to="/admin/statistik">Gesamtwerte bearbeiten</Link>}
        </div>
      </div>

      {team.games === 0 && (
        <p className="card">
          Noch keine abgeschlossenen Spiele. Sobald ein Spiel abgeschlossen ist, erscheinen hier die Werte.{' '}
          <Link to="/ergebnisse">Zu den Ergebnissen</Link>
        </p>
      )}

      <h3 className="group-title">Team</h3>
      <div className="tile-grid">
        <Tile label="Spiele" value={team.games} />
        <Tile label="Siege" value={team.wins} tone="good" />
        <Tile label="Unentschieden" value={team.draws} />
        <Tile label="Niederlagen" value={team.losses} tone="bad" />
        <Tile label="Siegquote" value={formatPercent(team.winRate)} />
        <Tile label="Tore" value={team.goalsFor} />
        <Tile label="Gegentore" value={team.goalsAgainst} />
        <Tile label="Tordifferenz" value={formatDiff(team.goalDiff)} tone={team.goalDiff > 0 ? 'good' : team.goalDiff < 0 ? 'bad' : ''} />
      </div>

      <h3 className="group-title top-gap">Ranglisten</h3>
      <div className="rank-grid">
        <RankList title="Torschützen" rows={buildRanking(rows, 'goals')} unitOne="Tor" unitMany="Tore" />
        <RankList title="Vorlagengeber" rows={buildRanking(rows, 'assists')} unitOne="Vorlage" unitMany="Vorlagen" />
        <RankList title="Meiste Einsätze" rows={buildRanking(rows, 'games')} unitOne="Einsatz" unitMany="Einsätze" />
        <RankList title="Spieler des Spiels" rows={buildRanking(rows, 'motm')} unitOne="Auszeichnung" unitMany="Auszeichnungen" />
      </div>

      <h3 className="group-title top-gap">Spielerstatistik</h3>
      {rows.length === 0 ? (
        <p className="card">Im Kader sind noch keine Spieler. <Link to="/kader">Zum Kader</Link></p>
      ) : (
        <div className="card table-wrap">
          <table className="stats-table">
            <thead>
              <tr>
                <th className="sticky-col">
                  <button className="th-btn" onClick={() => changeSort('name')}>Spieler{arrow('name')}</button>
                </th>
                {COLUMNS.map((c) => (
                  <th key={c.key} title={c.title ?? c.label} aria-sort={sort.key === c.key ? (sort.dir === 'desc' ? 'descending' : 'ascending') : 'none'}>
                    <button className="th-btn" onClick={() => changeSort(c.key)} aria-label={c.title ?? c.label}>{c.label}{arrow(c.key)}</button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={r.player.id}>
                  <td className="sticky-col">
                    <Link to={'/statistik/spieler/' + r.player.id}>
                      <span className="num">{r.player.jersey_number}</span> {r.player.name}
                    </Link>
                  </td>
                  {COLUMNS.map((c) => (
                    <td key={c.key} className={r[c.key] === 0 ? 'zero' : ''}>{r[c.key]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
