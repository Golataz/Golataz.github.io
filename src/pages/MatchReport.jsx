import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabaseConfigured } from '../lib/supabase.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { listPlayers } from '../lib/players.js'
import { OUTCOME_LABEL, formatDateTime, getMatch, matchSides, outcomeOf, plural } from '../lib/matches.js'
import { PlayerFace } from '../components/PlayerChip.jsx'
import Crest from '../components/Crest.jsx'
import { useCrests } from '../lib/crests.js'

// Eine Gruppe wie "Torschützen" mit einer Zeile pro Spieler
function StatGroup({ title, rows }) {
  if (rows.length === 0) return null
  return (
    <div className="card stat-group">
      <h3>{title}</h3>
      <ul>
        {rows.map((r) => (
          <li key={r.player.id}>
            <span>{r.player.name}</span>
            <strong>{r.text}</strong>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function MatchReport() {
  const { id } = useParams()
  const { hasAnyRole } = useAuth()
  const canEdit = hasAnyRole(['admin', 'trainer'])
  const crests = useCrests()

  const [data, setData] = useState(null) // { match, stats }
  const [players, setPlayers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!supabaseConfigured) {
      setLoading(false)
      return
    }
    setLoading(true)
    Promise.all([getMatch(id), listPlayers()])
      .then(([d, pl]) => { setData(d); setPlayers(pl) })
      .catch((e) => setError('Der Spielbericht konnte nicht geladen werden: ' + e.message))
      .finally(() => setLoading(false))
  }, [id])

  const playersById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players])

  if (loading) return <p className="card">Lade Spielbericht …</p>
  if (error) return <p className="notice error">{error}</p>
  if (!data) {
    return (
      <p className="card">
        Dieses Spiel gibt es nicht. <Link to="/ergebnisse">Zurück zu den Ergebnissen</Link>
      </p>
    )
  }

  const { match, stats } = data
  const planned = match.status === 'planned'
  const sides = matchSides(match)
  const outcome = planned ? null : outcomeOf(match.goals_for, match.goals_against)
  const motm = match.man_of_match_id ? playersById.get(match.man_of_match_id) : null

  // Zeilen der Spielerleistungen mit Spielerdaten verknüpfen (Spieler, die es nicht mehr gibt, fallen weg)
  const rows = stats
    .map((s) => ({ ...s, player: playersById.get(s.player_id) }))
    .filter((r) => r.player)
    .sort((a, b) => a.player.name.localeCompare(b.player.name, 'de'))

  const by = (field) => rows.filter((r) => r[field] > 0).sort((a, b) => b[field] - a[field] || a.player.name.localeCompare(b.player.name, 'de'))

  const scorers = by('goals').map((r) => ({ player: r.player, text: plural(r.goals, 'Tor', 'Tore') }))
  const assists = by('assists').map((r) => ({ player: r.player, text: plural(r.assists, 'Assist', 'Assists') }))
  const fouls = by('fouls').map((r) => ({ player: r.player, text: plural(r.fouls, 'Foul', 'Fouls') }))
  const cards = rows
    .filter((r) => r.yellow_cards > 0 || r.red_cards > 0)
    .map((r) => ({
      player: r.player,
      text: [
        r.yellow_cards > 0 ? plural(r.yellow_cards, 'gelbe Karte', 'gelbe Karten') : null,
        r.red_cards > 0 ? plural(r.red_cards, 'rote Karte', 'rote Karten') : null,
      ].filter(Boolean).join(', '),
    }))

  const hasDetails = scorers.length + assists.length + cards.length + fouls.length > 0

  return (
    <section>
      <p><Link to="/ergebnisse" className="back-link">← Alle Ergebnisse</Link></p>

      <div className="card report-head">
        <div className="match-meta">
          <span>{formatDateTime(match.played_at)}</span>
          <span>{match.is_home ? 'Heimspiel' : 'Auswärtsspiel'}</span>
          {match.competition && <span className="tag">{match.competition}</span>}
        </div>
        <div className="match-teams big">
          <span className={'team home' + (sides.ownIsHome ? ' own' : '')}>{sides.home} <Crest id={sides.ownIsHome ? crests.own : crests.byMatch.get(match.id)} size={32} /></span>
          <span className="score">{planned ? 'vs' : `${sides.homeGoals} : ${sides.awayGoals}`}</span>
          <span className={'team away' + (!sides.ownIsHome ? ' own' : '')}><Crest id={sides.ownIsHome ? crests.byMatch.get(match.id) : crests.own} size={32} /> {sides.away}</span>
        </div>
        <div>
          {planned ? <span className="outcome planned">Geplant</span> : <span className={'outcome ' + outcome}>{OUTCOME_LABEL[outcome]}</span>}
        </div>
        {canEdit && (
          <p><Link className="btn small secondary" to={`/ergebnisse/${match.id}/bearbeiten`}>Bearbeiten</Link></p>
        )}
      </div>

      {planned && <p className="card">Dieses Spiel wurde noch nicht gespielt. Der Spielbericht folgt nach dem Spiel.</p>}

      {!planned && motm && (
        <div className="motm">
          <span className="motm-label">⭐ Spieler des Spiels</span>
          <PlayerFace player={motm} variant="bench" />
        </div>
      )}

      {!planned && match.report && (
        <div className="card">
          <h3>Spielbericht</h3>
          <p className="report-text">{match.report}</p>
        </div>
      )}

      {!planned && !match.report && !hasDetails && !motm && (
        <p className="card muted">Zu diesem Spiel gibt es noch keinen Bericht und keine Einzelleistungen.</p>
      )}

      {!planned && (
        <div className="stat-grid">
          <StatGroup title="Torschützen" rows={scorers} />
          <StatGroup title="Assists" rows={assists} />
          <StatGroup title="Karten" rows={cards} />
          <StatGroup title="Fouls" rows={fouls} />
        </div>
      )}

      {!planned && rows.length > 0 && (
        <div className="card">
          <h3>Eingesetzte Spieler ({rows.length})</h3>
          <p className="muted">{rows.map((r) => r.player.name).join(' · ')}</p>
        </div>
      )}
    </section>
  )
}
