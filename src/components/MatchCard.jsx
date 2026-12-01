import { Link } from 'react-router-dom'
import Crest from './Crest.jsx'
import { OUTCOME_LABEL, formatDateTime, matchSides, outcomeOf } from '../lib/matches.js'

// Eine Zeile in der Spielübersicht. Geplante Spiele zeigen "vs", abgeschlossene das Ergebnis.
export default function MatchCard({ match, canEdit, crests }) {
  const planned = match.status === 'planned'
  const sides = matchSides(match)
  const homeCrest = sides.ownIsHome ? crests?.own : crests?.opp
  const awayCrest = sides.ownIsHome ? crests?.opp : crests?.own
  const outcome = planned ? null : outcomeOf(match.goals_for, match.goals_against)

  return (
    <article className={'match-card' + (planned ? ' planned' : '')}>
      <Link className="match-main" to={'/ergebnisse/' + match.id}>
        <div className="match-meta">
          <span>{formatDateTime(match.played_at)}</span>
          <span>{match.is_home ? 'Heimspiel' : 'Auswärtsspiel'}</span>
          {match.competition && <span className="tag">{match.competition}</span>}
        </div>

        <div className="match-teams">
          <span className={'team home' + (sides.ownIsHome ? ' own' : '')}>{sides.home} <Crest id={homeCrest} size={24} /></span>
          <span className="score">{planned ? 'vs' : `${sides.homeGoals} : ${sides.awayGoals}`}</span>
          <span className={'team away' + (!sides.ownIsHome ? ' own' : '')}><Crest id={awayCrest} size={24} /> {sides.away}</span>
        </div>

        <div>
          {planned ? (
            <span className="outcome planned">Geplant</span>
          ) : (
            <span className={'outcome ' + outcome}>{OUTCOME_LABEL[outcome]}</span>
          )}
        </div>
      </Link>

      {canEdit && (
        <Link className="btn small secondary" to={`/ergebnisse/${match.id}/bearbeiten`}>Bearbeiten</Link>
      )}
    </article>
  )
}
