import { useMemo, useRef, useState } from 'react'
import { ARROW_TYPES, MAX_ARROWS, VIEWS, W, H, uid } from '../lib/tactics.js'

const R = 30 // Radius eines Spielermarkers (Zeicheneinheiten)
const SNAP = 40 // Pfeilenden rasten auf Markern ein, wenn sie näher als das sind
const MIN_ARROW = 24 // kürzere Striche gelten als versehentlich und werden verworfen

// ---------- Spielfeld ----------
function PitchLines() {
  const cx = W / 2
  const bands = 10
  const line = { fill: 'none', stroke: 'rgba(255,255,255,.85)', strokeWidth: 3 }
  return (
    <g>
      <rect x={-40} y={-40} width={W + 80} height={H + 80} className="tb-outside" />
      {Array.from({ length: bands }, (_, i) => (
        <rect key={i} x={0} y={(H / bands) * i} width={W} height={H / bands + 0.5} className={i % 2 ? 'tb-grass-b' : 'tb-grass-a'} />
      ))}
      {/* Tore */}
      <rect x={cx - 36.5} y={-20} width={73} height={20} className="tb-goal" />
      <rect x={cx - 36.5} y={H} width={73} height={20} className="tb-goal" />
      {/* Außenlinien und Mittellinie */}
      <rect x={0} y={0} width={W} height={H} {...line} />
      <line x1={0} y1={H / 2} x2={W} y2={H / 2} {...line} />
      <circle cx={cx} cy={H / 2} r={91.5} {...line} />
      <circle cx={cx} cy={H / 2} r={4} fill="rgba(255,255,255,.85)" />
      {/* Strafräume, Fünfmeterräume, Elfmeterpunkte, Strafraumbögen */}
      <rect x={cx - 201.6} y={0} width={403.2} height={165} {...line} />
      <rect x={cx - 91.6} y={0} width={183.2} height={55} {...line} />
      <circle cx={cx} cy={110} r={4} fill="rgba(255,255,255,.85)" />
      <path d={`M ${cx - 73.1} 165 A 91.5 91.5 0 0 0 ${cx + 73.1} 165`} {...line} />
      <rect x={cx - 201.6} y={H - 165} width={403.2} height={165} {...line} />
      <rect x={cx - 91.6} y={H - 55} width={183.2} height={55} {...line} />
      <circle cx={cx} cy={H - 110} r={4} fill="rgba(255,255,255,.85)" />
      <path d={`M ${cx - 73.1} ${H - 165} A 91.5 91.5 0 0 1 ${cx + 73.1} ${H - 165}`} {...line} />
      {/* Eckbereiche */}
      <path d="M 0 10 A 10 10 0 0 0 10 0" {...line} />
      <path d={`M ${W - 10} 0 A 10 10 0 0 0 ${W} 10`} {...line} />
      <path d={`M ${W} ${H - 10} A 10 10 0 0 0 ${W - 10} ${H}`} {...line} />
      <path d={`M 10 ${H} A 10 10 0 0 0 0 ${H - 10}`} {...line} />
    </g>
  )
}

// ---------- Pfeile ----------
const toUnits = (fx, fy) => [fx * W, fy * H]

// Verkürzt ein Pfeilende, wenn es auf einem Marker liegt, damit der Pfeil den Marker nicht überdeckt
function trim(point, other, markers) {
  const hit = markers.find((m) => Math.hypot(m.x * W - point[0], m.y * H - point[1]) < R + 6)
  if (!hit) return point
  const dx = other[0] - point[0]
  const dy = other[1] - point[1]
  const len = Math.hypot(dx, dy)
  if (len < 2 * R + 20) return point
  const d = R + 4
  return [point[0] + (dx / len) * d, point[1] + (dy / len) * d]
}

function ArrowShape({ arrow, markers, selected, draft }) {
  const t = ARROW_TYPES[arrow.type]
  let a = toUnits(arrow.x1, arrow.y1)
  let b = toUnits(arrow.x2, arrow.y2)
  const a0 = a
  const b0 = b
  a = trim(a, b0, markers)
  b = trim(b, a0, markers)
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len = Math.hypot(dx, dy)
  if (len < 1) return null
  const ux = dx / len
  const uy = dy / len
  const hl = Math.min(Math.max(t.width * 2.6, 22), len)
  const hw = hl * 0.5
  const bx = b[0] - ux * hl
  const by = b[1] - uy * hl
  const head = `${b[0]},${b[1]} ${bx - uy * hw},${by + ux * hw} ${bx + uy * hw},${by - ux * hw}`
  return (
    <g opacity={draft ? 0.8 : t.opacity} data-arrow={arrow.id}>
      {selected && <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#fff" strokeOpacity=".4" strokeWidth={t.width + 12} strokeLinecap="round" />}
      <line x1={a[0]} y1={a[1]} x2={bx} y2={by} stroke={t.color} strokeWidth={t.width} strokeDasharray={t.dash ?? undefined} strokeLinecap="round" />
      <polygon points={head} fill={t.color} />
      {/* breite, unsichtbare Linie: auf dem Handy lässt sich ein Pfeil so leichter antippen */}
      {!draft && <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="transparent" strokeWidth={36} data-arrow={arrow.id} />}
    </g>
  )
}

// ---------- Marker ----------
function Marker({ m, squadMap, selected, showNames }) {
  const [x, y] = toUnits(m.x, m.y)
  if (m.kind === 'ball') {
    return (
      <g transform={`translate(${x} ${y})`} data-marker={m.id} className="tb-marker">
        {selected && <circle r={26} className="tb-sel" />}
        <circle r={16} className="tb-ball" />
        <circle r={5} className="tb-ball-dot" />
      </g>
    )
  }
  const p = m.playerId ? squadMap.get(m.playerId) : null
  const main = p ? String(p.jersey_number) : m.label
  const name = p && showNames ? p.name.split(' ')[0].slice(0, 9) : ''
  return (
    <g transform={`translate(${x} ${y})`} data-marker={m.id} className="tb-marker">
      {selected && <circle r={R + 9} className="tb-sel" />}
      <circle r={R} className={m.kind === 'opp' ? 'tb-opp' : 'tb-own'} />
      <text className="tb-num" y={9} textAnchor="middle" fontSize={main.length > 2 ? 22 : 28}>{main}</text>
      {name && <text className="tb-name" y={R + 22} textAnchor="middle">{name}</text>}
    </g>
  )
}

function Scene({ data, squadMap, selected, showNames, draft }) {
  return (
    <>
      <PitchLines />
      {data.arrows.map((a) => (
        <ArrowShape key={a.id} arrow={a} markers={data.players} selected={selected?.kind === 'arrow' && selected.id === a.id} />
      ))}
      {draft && <ArrowShape arrow={draft} markers={data.players} draft />}
      {data.players.map((m) => (
        <Marker key={m.id} m={m} squadMap={squadMap} selected={selected?.kind === 'marker' && selected.id === m.id} showNames={showNames} />
      ))}
    </>
  )
}

const useSquadMap = (players) => useMemo(() => new Map((players ?? []).map((p) => [p.id, p])), [players])

// Kleine, nicht bedienbare Vorschau (für die Übersicht)
export function TacticsPreview({ data, players }) {
  const v = VIEWS[data.view] ?? VIEWS.full
  const squadMap = useSquadMap(players)
  return (
    <svg viewBox={`${v.x} ${v.y} ${v.w} ${v.h}`} className="tb-svg preview" role="img" aria-label="Vorschau des Spielzugs">
      <Scene data={data} squadMap={squadMap} showNames={false} />
    </svg>
  )
}

// ---------- Bedienbares Board ----------
// mode: 'select' (Marker verschieben) oder eine Pfeilart ('run', 'pass', 'shot', 'shift' = Pfeil ziehen).
// Verschieben und Zeichnen sind getrennte Modi, damit beim Verschieben nie versehentlich ein Pfeil entsteht.
export function TacticsBoard({ data, players, editable, mode, selected, onChange, onBegin, onSelect, onNotice, onDragStart, onDragEnd }) {
  const svgRef = useRef(null)
  const dataRef = useRef(data)
  dataRef.current = data
  const drag = useRef(null)
  const [draft, setDraft] = useState(null)
  const squadMap = useSquadMap(players)
  const v = VIEWS[data.view] ?? VIEWS.full

  // Bildschirmposition -> Anteil am Spielfeld (0..1)
  const toFraction = (e) => {
    const svg = svgRef.current
    const ctm = svg.getScreenCTM()
    if (!ctm) return null
    const pt = svg.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const p = pt.matrixTransform(ctm.inverse())
    return { x: Math.min(1, Math.max(0, p.x / W)), y: Math.min(1, Math.max(0, p.y / H)) }
  }

  const snap = (pos) => {
    let best = null
    let bestD = SNAP
    for (const m of dataRef.current.players) {
      const d = Math.hypot((m.x - pos.x) * W, (m.y - pos.y) * H)
      if (d < bestD) { best = m; bestD = d }
    }
    return best ? { x: best.x, y: best.y } : pos
  }

  const down = (e) => {
    if (!editable) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const pos = toFraction(e)
    if (!pos) return
    const hit = e.target.closest?.('[data-marker],[data-arrow]')
    const markerId = hit?.getAttribute('data-marker')
    const arrowId = hit?.getAttribute('data-arrow')

    if (mode === 'select') {
      if (markerId) {
        const m = dataRef.current.players.find((p) => p.id === markerId)
        if (!m) return
        onSelect({ kind: 'marker', id: markerId })
        drag.current = { id: markerId, dx: m.x - pos.x, dy: m.y - pos.y, sx: e.clientX, sy: e.clientY, begun: false }
        svgRef.current.setPointerCapture(e.pointerId)
      } else if (arrowId) {
        onSelect({ kind: 'arrow', id: arrowId })
      } else {
        onSelect(null)
      }
      return
    }

    // Zeichenmodus: Pfeil von hier aus ziehen (Start rastet auf einem Marker ein)
    if (dataRef.current.arrows.length >= MAX_ARROWS) {
      onNotice?.('Es sind höchstens ' + MAX_ARROWS + ' Pfeile pro Szenario möglich.')
      return
    }
    const start = snap(pos)
    drag.current = { drawing: true }
    setDraft({ id: 'draft', type: mode, x1: start.x, y1: start.y, x2: start.x, y2: start.y })
    svgRef.current.setPointerCapture(e.pointerId)
  }

  const move = (e) => {
    const d = drag.current
    if (!d) return
    const pos = toFraction(e)
    if (!pos) return
    if (d.drawing) {
      const end = snap(pos)
      setDraft((cur) => (cur ? { ...cur, x2: end.x, y2: end.y } : cur))
      return
    }
    if (!d.begun) {
      // Erst nach ein paar Pixeln Bewegung gilt es als Verschieben (ein einfacher Tipp ändert nichts)
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return
      d.begun = true
      onBegin?.()
      onDragStart?.(d.id)
    }
    const x = Math.min(1, Math.max(0, pos.x + d.dx))
    const y = Math.min(1, Math.max(0, pos.y + d.dy))
    const cur = dataRef.current
    onChange({ ...cur, players: cur.players.map((p) => (p.id === d.id ? { ...p, x, y } : p)) })
  }

  const up = (e) => {
    const d = drag.current
    drag.current = null
    if (svgRef.current?.hasPointerCapture?.(e.pointerId)) svgRef.current.releasePointerCapture(e.pointerId)
    if (d && !d.drawing && d.begun) onDragEnd?.(d.id)
    if (d?.drawing) {
      const a = draft
      setDraft(null)
      if (!a) return
      if (Math.hypot((a.x2 - a.x1) * W, (a.y2 - a.y1) * H) < MIN_ARROW) return
      onBegin?.()
      const cur = dataRef.current
      const id = uid()
      onChange({ ...cur, arrows: [...cur.arrows, { id, type: a.type, x1: a.x1, y1: a.y1, x2: a.x2, y2: a.y2 }] })
    }
  }

  const cancel = () => {
    const d = drag.current
    drag.current = null
    if (d && !d.drawing && d.begun) onDragEnd?.(d.id)
    setDraft(null)
  }

  return (
    <svg
      ref={svgRef}
      viewBox={`${v.x} ${v.y} ${v.w} ${v.h}`}
      className={'tb-svg' + (editable ? ' editable mode-' + mode : '')}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={cancel}
      onContextMenu={editable ? (e) => e.preventDefault() : undefined}
      role="img"
      aria-label="Taktikboard"
    >
      <Scene data={data} squadMap={squadMap} selected={selected} showNames draft={draft} />
    </svg>
  )
}
