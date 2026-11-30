import { Link } from 'react-router-dom'
import { photoUrl } from '../lib/players.js'
import { positionInfo } from '../lib/positions.js'

function initials(name) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')
}

export default function PlayerCard({ player, canEdit, onEdit, onDelete }) {
  const url = photoUrl(player.photo_path)
  const pos = positionInfo(player.player_position)

  return (
    <article className="player-card">
      <span className="player-number">{player.jersey_number}</span>

      <div className="avatar">
        {url ? (
          <img src={url} alt={'Profilbild von ' + player.name} loading="lazy" />
        ) : (
          <span aria-hidden="true">{initials(player.name)}</span>
        )}
      </div>

      <h3 className="player-name">
        <Link to={'/statistik/spieler/' + player.id} className="plain-link" title="Statistiken ansehen">{player.name}</Link>
      </h3>
      <span className="chip on" title={pos?.label}>{player.player_position}</span>
      <p className="muted">{pos?.label}</p>

      {canEdit && (
        <div className="card-actions">
          <button className="btn small secondary" onClick={() => onEdit(player)}>Bearbeiten</button>
          <button className="btn small danger" onClick={() => onDelete(player)}>Löschen</button>
        </div>
      )}
    </article>
  )
}
