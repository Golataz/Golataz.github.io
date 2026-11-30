import { useDroppable } from '@dnd-kit/core'
import PlayerChip from './PlayerChip.jsx'

// Die Ersatzbank: alle Kaderspieler, die nicht in der Startelf stehen.
// Ein hierher gezogener Spieler wird aus der Startelf genommen.
export default function Bench({ players, canEdit }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'bench' })

  return (
    <section ref={setNodeRef} className={'bench' + (isOver ? ' over' : '')}>
      <h3 className="group-title">Ersatzbank ({players.length})</h3>
      {players.length === 0 ? (
        <p className="muted">Alle Spieler des Kaders stehen in der Startelf.</p>
      ) : (
        <div className="bench-list">
          {players.map((p) => (
            <PlayerChip key={p.id} player={p} variant="bench" canEdit={canEdit} />
          ))}
        </div>
      )}
    </section>
  )
}
