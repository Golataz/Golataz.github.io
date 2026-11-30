import { useDroppable } from '@dnd-kit/core'
import PlayerChip from './PlayerChip.jsx'
import { FORMATIONS } from '../lib/formations.js'

// Ein Platz auf dem Feld: nimmt gezogene Spieler an und zeigt den aktuellen Spieler oder einen leeren Platz.
function PitchSlot({ slot, index, player, canEdit, onRemove }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'slot:' + index })

  return (
    <div
      ref={setNodeRef}
      className={'pitch-slot' + (isOver ? ' over' : '')}
      style={{ left: slot.x + '%', top: slot.y + '%' }}
    >
      {player ? (
        <PlayerChip player={player} variant="pitch" canEdit={canEdit} onRemove={() => onRemove(index)} />
      ) : (
        <div className="slot-empty" title="Freier Platz">
          <span>{slot.pos}</span>
        </div>
      )}
    </div>
  )
}

export default function Pitch({ formation, assignment, playersById, canEdit, onRemove }) {
  const slots = FORMATIONS[formation]

  return (
    <div className="pitch">
      <svg className="pitch-lines" viewBox="0 0 100 130" preserveAspectRatio="none" aria-hidden="true">
        <g fill="none" stroke="rgba(255,255,255,.4)" strokeWidth="0.5">
          <rect x="2" y="2" width="96" height="126" />
          <line x1="2" y1="65" x2="98" y2="65" />
          <circle cx="50" cy="65" r="10" />
          <rect x="22" y="2" width="56" height="20" />
          <rect x="38" y="2" width="24" height="7" />
          <rect x="22" y="108" width="56" height="20" />
          <rect x="38" y="121" width="24" height="7" />
        </g>
      </svg>

      {slots.map((slot, i) => (
        <PitchSlot
          key={i}
          slot={slot}
          index={i}
          player={assignment[i] ? playersById.get(assignment[i]) : null}
          canEdit={canEdit}
          onRemove={onRemove}
        />
      ))}
    </div>
  )
}
