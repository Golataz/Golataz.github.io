import { supabase } from './supabase.js'
import { friendlyError } from './players.js'
import { ARROW_TYPES, MAX_ARROWS, MAX_MARKERS, normalizeData, uid } from './tactics.js'

// ---------------------------------------------------------------------------
// Datenmodell der Live-Besprechung
// Jedes Element ist eine eigene Zeile (live_items):
//   marker: id = Marker-ID,  data = { kind, playerId, label, x, y }
//   arrow:  id = Pfeil-ID,   data = { type, x1, y1, x2, y2 }
//   meta:   id = 'view'  data = { value: 'full'|'attack' }
//           id = 'note'  data = { text }
// Weil jedes Element einzeln gespeichert wird, überschreiben sich Änderungen an
// verschiedenen Elementen nie gegenseitig. Bei zwei Änderungen am selben Element
// gilt die zuletzt von der Datenbank bestätigte.
// ---------------------------------------------------------------------------

const r4 = (n) => Math.round(n * 10000) / 10000
export const MAX_NOTE = 500

export const markerData = (p) => ({ kind: p.kind, playerId: p.playerId ?? null, label: p.label ?? '', x: r4(p.x), y: r4(p.y) })
export const arrowData = (a) => ({ type: a.type, x1: r4(a.x1), y1: r4(a.y1), x2: r4(a.x2), y2: r4(a.y2) })

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

export const emptyBoard = () => ({ view: 'full', players: [], arrows: [] })

// Zeilen aus der Datenbank -> { board, note }
export function itemsToState(rows) {
  let view = 'full'
  let note = ''
  const players = []
  const arrows = []
  for (const r of rows ?? []) {
    if (r.deleted) continue
    if (r.item_type === 'meta') {
      if (r.id === 'view') view = r.data?.value === 'attack' ? 'attack' : 'full'
      if (r.id === 'note') note = String(r.data?.text ?? '').slice(0, MAX_NOTE)
    } else if (r.item_type === 'marker') {
      players.push({ id: r.id, ...r.data })
    } else if (r.item_type === 'arrow') {
      arrows.push({ id: r.id, ...r.data })
    }
  }
  // gleiche Reihenfolge bei allen Teilnehmern: Ball zuletzt (liegt oben), sonst nach ID
  players.sort((a, b) => (a.kind === 'ball') - (b.kind === 'ball') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  arrows.sort((a, b) => (a.id < b.id ? -1 : 1))
  const n = normalizeData({ view, players, arrows })
  return { board: { view: n.view, players: n.players, arrows: n.arrows }, note }
}

// Ein einzelnes Ereignis (Realtime) auf den Stand anwenden. Gibt einen neuen Stand zurück.
export function applyRow(state, row) {
  const { board, note } = state
  if (row.item_type === 'meta') {
    if (row.id === 'view') return { board: { ...board, view: !row.deleted && row.data?.value === 'attack' ? 'attack' : 'full' }, note }
    if (row.id === 'note') return { board, note: row.deleted ? '' : String(row.data?.text ?? '').slice(0, MAX_NOTE) }
    return state
  }
  if (row.item_type === 'marker') {
    const rest = board.players.filter((p) => p.id !== row.id)
    if (row.deleted) return { board: { ...board, players: rest }, note }
    const n = normalizeData({ players: [{ id: row.id, ...row.data }] }).players[0]
    const old = board.players.find((p) => p.id === row.id)
    const players = old ? board.players.map((p) => (p.id === row.id ? n : p)) : [...rest, n]
    return { board: { ...board, players }, note }
  }
  if (row.item_type === 'arrow') {
    const rest = board.arrows.filter((a) => a.id !== row.id)
    if (row.deleted) return { board: { ...board, arrows: rest }, note }
    const n = normalizeData({ arrows: [{ id: row.id, ...row.data }] }).arrows[0]
    const old = board.arrows.find((a) => a.id === row.id)
    const arrows = old ? board.arrows.map((a) => (a.id === row.id ? n : a)) : [...rest, n]
    return { board: { ...board, arrows }, note }
  }
  return state
}

// Unterschied zwischen zwei Boards -> Liste der Elemente, die geschrieben werden müssen
export function diffBoard(prev, next) {
  const out = []
  const pMap = new Map(prev.players.map((p) => [p.id, p]))
  const nMap = new Map(next.players.map((p) => [p.id, p]))
  for (const p of next.players) {
    const o = pMap.get(p.id)
    if (!o || !same(markerData(o), markerData(p))) out.push({ id: p.id, type: 'marker', data: markerData(p), deleted: false })
  }
  for (const p of prev.players) if (!nMap.has(p.id)) out.push({ id: p.id, type: 'marker', data: {}, deleted: true })

  const paMap = new Map(prev.arrows.map((a) => [a.id, a]))
  const naMap = new Map(next.arrows.map((a) => [a.id, a]))
  for (const a of next.arrows) {
    const o = paMap.get(a.id)
    if (!o || !same(arrowData(o), arrowData(a))) out.push({ id: a.id, type: 'arrow', data: arrowData(a), deleted: false })
  }
  for (const a of prev.arrows) if (!naMap.has(a.id)) out.push({ id: a.id, type: 'arrow', data: {}, deleted: true })

  if (prev.view !== next.view) out.push({ id: 'view', type: 'meta', data: { value: next.view }, deleted: false })
  return out
}

// Szenario (oder Vorlage) als Startpunkt: immer mit NEUEN IDs, damit das Original nie verändert wird
export function boardFromScenario(data) {
  const n = normalizeData(data)
  return {
    view: n.view,
    players: n.players.map((p) => ({ ...p, id: uid() })),
    arrows: n.arrows.map((a) => ({ ...a, id: uid() })),
  }
}

export function boardToItems(board) {
  const items = [{ id: 'view', type: 'meta', data: { value: board.view }, deleted: false }]
  for (const p of board.players) items.push({ id: p.id, type: 'marker', data: markerData(p), deleted: false })
  for (const a of board.arrows) items.push({ id: a.id, type: 'arrow', data: arrowData(a), deleted: false })
  return items
}

// Szenario-Format zum Speichern als dauerhaftes Szenario
export const boardToScenarioData = (board) => normalizeData({ ...board })

// Stellt eine Formation auf: die eigenen Marker werden auf die Positionen der Formation gesetzt
// (von hinten nach vorn und von links nach rechts zugeordnet). Gegner, Ball und Pfeile bleiben.
export function applyFormation(board, slots) {
  const own = board.players.filter((p) => p.kind === 'own')
  if (own.length === 0) return board
  const pos = slots.map((s) => ({ x: s.x / 100, y: 0.03 + (s.y / 100) * 0.94 }))
  const byRole = (a, b) => b.y - a.y || a.x - b.x
  const sortedOwn = [...own].sort(byRole)
  const sortedPos = [...pos].sort(byRole)
  const target = new Map()
  sortedOwn.slice(0, sortedPos.length).forEach((p, i) => target.set(p.id, sortedPos[i]))
  return {
    ...board,
    view: 'full',
    players: board.players.map((p) => (target.has(p.id) ? { ...p, x: target.get(p.id).x, y: target.get(p.id).y } : p)),
  }
}

export { ARROW_TYPES, MAX_ARROWS, MAX_MARKERS }

// ---------------------------------------------------------------------------
// Datenbank
// ---------------------------------------------------------------------------
function fail(error) {
  if (error.code === '42501' || /Keine Berechtigung|Nur Admins/i.test(error.message ?? '')) {
    throw Object.assign(new Error('Dafür fehlt dir die Berechtigung (oder die Besprechung ist beendet).'), { code: '42501' })
  }
  if (error.code === '42883' || error.code === 'PGRST202') {
    throw new Error('Die Live-Funktion ist in Supabase noch nicht eingerichtet. Bitte die SQL-Migration 12 ausführen.')
  }
  if (error.code === '42P01') {
    throw new Error('Die Live-Tabellen fehlen in Supabase. Bitte die SQL-Migration 12 ausführen.')
  }
  throw new Error(friendlyError(error))
}

const SESSION_COLUMNS = 'id, name, edit_mode, status, created_by, created_at, ended_at'

export async function listSessions() {
  const { data, error } = await supabase.from('live_sessions').select(SESSION_COLUMNS).order('created_at', { ascending: false }).limit(30)
  if (error) fail(error)
  return data
}

export async function getSession(id) {
  const { data, error } = await supabase.from('live_sessions').select(SESSION_COLUMNS).eq('id', id).maybeSingle()
  if (error) {
    if (error.code === '22P02') return null // ungültige ID in der Adresse
    fail(error)
  }
  return data
}

export async function getItems(id) {
  const { data, error } = await supabase
    .from('live_items')
    .select('id, item_type, data, deleted')
    .eq('session_id', id)
    .limit(1000)
  if (error) fail(error)
  return data
}

export async function createSession(name, editMode, board) {
  const { data, error } = await supabase.rpc('create_live_session', {
    p_name: name.trim(),
    p_edit_mode: editMode,
    p_items: boardToItems(board),
  })
  if (error) fail(error)
  return data
}

export async function writeItems(sessionId, items) {
  // in Paketen senden (die Datenbank erlaubt höchstens 200 pro Aufruf)
  for (let i = 0; i < items.length; i += 150) {
    const { error } = await supabase.rpc('live_upsert_items', { p_session: sessionId, p_items: items.slice(i, i + 150) })
    if (error) fail(error)
  }
}

async function updateSession(id, patch) {
  const { data, error } = await supabase.from('live_sessions').update(patch).eq('id', id).select('id')
  if (error) fail(error)
  if (!data || data.length === 0) throw new Error('Das hat nicht geklappt: Dir fehlt die Berechtigung, oder die Besprechung existiert nicht mehr.')
}

export const endSession = (id) => updateSession(id, { status: 'ended' })
export const setEditMode = (id, editMode) => updateSession(id, { edit_mode: editMode })

export async function deleteSession(id) {
  const { data, error } = await supabase.from('live_sessions').delete().eq('id', id).select('id')
  if (error) fail(error)
  if (!data || data.length === 0) throw new Error('Löschen nicht möglich: Dir fehlt die Berechtigung, oder die Besprechung existiert nicht mehr.')
}
