import { useDraggable } from '@dnd-kit/core'
import { photoUrl } from '../lib/players.js'

function initials(name) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')
}

// Nur die Darstellung: Bild, Trikotnummer, Name. Wird auch für das "Schwebebild" beim Ziehen benutzt.
// variant: 'pitch' (klein, auf dem Feld), 'bench' (Zeile auf der Bank), 'overlay' (beim Ziehen)
export function PlayerFace({ player, variant }) {
  const url = photoUrl(player.photo_path)
  return (
    <div className={'pchip pchip-' + variant}>
      <div className="pchip-avatar">
        {url ? <img src={url} alt="" draggable="false" /> : <span aria-hidden="true">{initials(player.name)}</span>}
        <span className="pchip-number">{player.jersey_number}</span>
      </div>
      <span className="pchip-name">{player.name}</span>
    </div>
  )
}

// Ziehbare Version. Ohne Bearbeitungsrecht (canEdit = false) lässt sich nichts ziehen.
export default function PlayerChip({ player, variant, canEdit, onRemove }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: 'player:' + player.id,
    disabled: !canEdit,
  })

  return (
    <div className={'pchip-wrap' + (isDragging ? ' dragging' : '')}>
      <div
        ref={setNodeRef}
        className={'pchip-drag' + (canEdit ? ' can-drag' : '')}
        {...(canEdit ? listeners : {})}
        {...(canEdit ? attributes : {})}
      >
        <PlayerFace player={player} variant={variant} />
      </div>
      {canEdit && onRemove && (
        <button
          type="button"
          className="pchip-remove"
          aria-label={player.name + ' auf die Ersatzbank setzen'}
          title="Auf die Ersatzbank setzen"
          onClick={onRemove}
        >
          ✕
        </button>
      )}
    </div>
  )
}
