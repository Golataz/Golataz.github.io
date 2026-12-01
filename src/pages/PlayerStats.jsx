import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabaseConfigured } from '../lib/supabase.js'
import { listPlayers, photoUrl } from '../lib/players.js'
import { positionInfo } from '../lib/positions.js'
import { OUTCOME_LABEL, formatDateTime, outcomeOf } from '../lib/matches.js'
import { computePlayerStats, loadStatsData, playerMatchLog } from '../lib/stats.js'

function Tile({ label, value }) {
  return (
    <div className="tile">
      <span className="tile-value">{value}</span>
      <span className="tile-label">{label}</span>
    </div>
  )
}

export default function PlayerStats() {
  const { id } = useParams()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!supabaseConfigured) {
      setLoading(false)
      return
    }
    setLoading(true)
    Promise.all([listPlayers(), loadStatsData()])
      .then(([players, { matches, stats, playerBaselines }]) => setData({ players, matches, stats, playerBaselines }))
      .catch((e) => setError('Die Statistiken konnten nicht geladen werden: ' + e.message))
      .finally(() => setLoading(false))
  }, [id])

  const row = useMemo(
    () => (data ? computePlayerStats(data.players, data.matches, data.stats, data.playerBaselines).find((r) => r.player.id === id) : null),
    [data, id]
  )
  const log = useMemo(() => (data && row ? playerMatchLog(id, data.matches, data.stats, row.countsFrom) : []), [data, row, id])

  if (loading) return <p className="card">Lade Spielerprofil …</p>
  if (!supabaseConfigured) return <p className="card">Supabase ist nicht verbunden.</p>
  if (error) return <p className="notice error">{error}</p>
  if (!row) {
    return <p className="card">Diesen Spieler gibt es nicht (mehr). <Link to="/statistik">Zurück zu den Statistiken</Link></p>
  }

  const { player } = row
  const url = photoUrl(player.photo_path)
  const pos = positionInfo(player.player_position)

  return (
    <section>
      <p><Link to="/statistik" className="back-link">← Alle Statistiken</Link></p>

      <div className="card profile-head">
        <div className="avatar big">
          {url ? <img src={url} alt={'Profilbild von ' + player.name} /> : <span aria-hidden="true">{player.name.slice(0, 2).toUpperCase()}</span>}
        </div>
        <div>
          <h2>{player.name}</h2>
          <p className="muted">
            <span className="chip on">{player.player_position}</span> {pos?.label} · Rückennummer {player.jersey_number}
          </p>
        </div>
      </div>

      {row.manual && (
        <p className="muted">
          Gesamtwerte = manuell eingetragene Ausgangswerte plus Leistungen aus Spielen seit {new Date(row.countsFrom).toLocaleDateString('de-DE')}.
        </p>
      )}
      <div className="tile-grid">
        <Tile label="Spiele" value={row.games} />
        <Tile label="Tore" value={row.goals} />
        <Tile label="Vorlagen" value={row.assists} />
        <Tile label="Gelbe Karten" value={row.yellow} />
        <Tile label="Rote Karten" value={row.red} />
        <Tile label="Fouls" value={row.fouls} />
        <Tile label="Spieler des Spiels" value={row.motm} />
      </div>

      <h3 className="group-title top-gap">Einsätze</h3>
      {log.length === 0 ? (
        <p className="card">Noch keine Einsätze in abgeschlossenen Spielen.</p>
      ) : (
        <div className="card table-wrap">
          <table className="stats-table">
            <thead>
              <tr>
                <th>Spiel</th><th>Ergebnis</th><th>Tore</th><th>Vorlagen</th><th>Gelb</th><th>Rot</th><th>Fouls</th><th title="Spieler des Spiels">⭐</th>
              </tr>
            </thead>
            <tbody>
              {log.map(({ match, stat, isMotm, counted }) => {
                const outcome = outcomeOf(match.goals_for, match.goals_against)
                return (
                  <tr key={match.id} className={counted ? '' : 'uncounted'}>
                    <td className="left">
                      <Link to={'/ergebnisse/' + match.id}>gegen {match.opponent}</Link>
                      <br /><span className="muted">{formatDateTime(match.played_at)}{!counted && ' · in den Ausgangswerten enthalten'}</span>
                    </td>
                    <td><span className={'outcome ' + outcome} title={OUTCOME_LABEL[outcome]}>{match.goals_for}:{match.goals_against}</span></td>
                    <td className={stat.goals === 0 ? 'zero' : ''}>{stat.goals}</td>
                    <td className={stat.assists === 0 ? 'zero' : ''}>{stat.assists}</td>
                    <td className={stat.yellow_cards === 0 ? 'zero' : ''}>{stat.yellow_cards}</td>
                    <td className={stat.red_cards === 0 ? 'zero' : ''}>{stat.red_cards}</td>
                    <td className={stat.fouls === 0 ? 'zero' : ''}>{stat.fouls}</td>
                    <td>{isMotm ? '⭐' : ''}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
