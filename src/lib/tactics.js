import { supabase } from './supabase.js'
import { friendlyError } from './players.js'

// ---------- Spielfeld ----------
// Das Feld wird in "Zeicheneinheiten" gezeichnet: 1 Meter = 10 Einheiten, 68 x 105 m.
// Gespeichert wird aber nie in Einheiten oder Pixeln, sondern als Anteil 0..1 von Breite und Höhe.
// So sieht jedes Szenario auf jedem Bildschirm gleich aus.
export const W = 680
export const H = 1050
export const PAD = 40 // Rand um das Feld (für Tore und Eckfahnen)

// Sichtbarer Ausschnitt: ganzes Feld oder nur die Angriffshälfte (für Ecken und Freistöße)
export const VIEWS = {
  full: { x: -PAD, y: -PAD, w: W + 2 * PAD, h: H + 2 * PAD },
  attack: { x: -PAD, y: -PAD, w: W + 2 * PAD, h: 600 },
}

export const MAX_MARKERS = 30
export const MAX_ARROWS = 60

export const CATEGORIES = [
  { key: 'corner', label: 'Ecke' },
  { key: 'free_kick', label: 'Freistoß' },
  { key: 'throw_in', label: 'Einwurf' },
  { key: 'goal_kick', label: 'Abstoß' },
  { key: 'kick_off', label: 'Anstoß' },
  { key: 'counter', label: 'Konter' },
  { key: 'pressing', label: 'Pressing' },
  { key: 'custom', label: 'Eigener Spielzug' },
]
export const categoryLabel = (key) => CATEGORIES.find((c) => c.key === key)?.label ?? key

// Darstellung der vier Pfeilarten
export const ARROW_TYPES = {
  run: { label: 'Laufweg', color: '#ffd166', width: 5, dash: '14 10', opacity: 1 },
  pass: { label: 'Passweg', color: '#4dd0ff', width: 5, dash: null, opacity: 1 },
  shot: { label: 'Schuss', color: '#ff5d6c', width: 7, dash: null, opacity: 1 },
  shift: { label: 'Mannschaftsbewegung', color: '#22e08a', width: 14, dash: null, opacity: 0.55 },
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3)

// ---------- Datenformat ----------
// { v: 1, view, players: [{ id, kind: 'own'|'opp'|'ball', playerId, label, x, y }],
//   arrows: [{ id, type, x1, y1, x2, y2 }] }
export const emptyData = (view = 'full') => ({ v: 1, view, players: [], arrows: [] })

const num = (v, def) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : def
}

// Macht aus beliebigen (auch alten oder fehlerhaften) Daten ein sauberes Szenario.
export function normalizeData(raw) {
  const players = (Array.isArray(raw?.players) ? raw.players : []).slice(0, MAX_MARKERS).map((p) => ({
    id: typeof p?.id === 'string' && p.id ? p.id : uid(),
    kind: ['own', 'opp', 'ball'].includes(p?.kind) ? p.kind : 'own',
    playerId: typeof p?.playerId === 'string' && p.playerId ? p.playerId : null,
    label: String(p?.label ?? '').slice(0, 3),
    x: num(p?.x, 0.5),
    y: num(p?.y, 0.5),
  }))
  const arrows = (Array.isArray(raw?.arrows) ? raw.arrows : []).slice(0, MAX_ARROWS).map((a) => ({
    id: typeof a?.id === 'string' && a.id ? a.id : uid(),
    type: ARROW_TYPES[a?.type] ? a.type : 'run',
    x1: num(a?.x1, 0.5), y1: num(a?.y1, 0.5), x2: num(a?.x2, 0.5), y2: num(a?.y2, 0.5),
  }))
  return { v: 1, view: raw?.view === 'attack' ? 'attack' : 'full', players, arrows }
}

const r4 = (n) => Math.round(n * 10000) / 10000

// Für das Speichern: gerundete Koordinaten (4 Nachkommastellen reichen für jede Bildschirmgröße)
export function serializeData(data) {
  const d = normalizeData(data)
  return {
    v: 1,
    view: d.view,
    players: d.players.map((p) => ({ ...p, x: r4(p.x), y: r4(p.y) })),
    arrows: d.arrows.map((a) => ({ ...a, x1: r4(a.x1), y1: r4(a.y1), x2: r4(a.x2), y2: r4(a.y2) })),
  }
}

// Spiegelt ein Szenario links/rechts (aus "Ecke von links" wird "Ecke von rechts")
export function mirrorData(data) {
  return {
    ...data,
    players: data.players.map((p) => ({ ...p, x: 1 - p.x })),
    arrows: data.arrows.map((a) => ({ ...a, x1: 1 - a.x1, x2: 1 - a.x2 })),
  }
}

// ---------- Datenbank ----------
const COLUMNS = 'id, name, category, description, data, updated_at'

function fail(error) {
  if (error.code === '23514') throw new Error('Das Szenario ist ungültig oder zu groß.')
  throw new Error(friendlyError(error))
}

const fromRow = (row) => ({ ...row, data: normalizeData(row.data) })

export async function listScenarios() {
  const { data, error } = await supabase.from('tactic_scenarios').select(COLUMNS).order('updated_at', { ascending: false })
  if (error) fail(error)
  return data.map(fromRow)
}

// Gibt null zurück, wenn es das Szenario nicht gibt
export async function getScenario(id) {
  const { data, error } = await supabase.from('tactic_scenarios').select(COLUMNS).eq('id', id).maybeSingle()
  if (error) {
    if (error.code === '22P02') return null // ungültige ID in der Adresse
    fail(error)
  }
  return data ? fromRow(data) : null
}

// Legt ein Szenario an (id = null) oder ändert es. Gibt die ID zurück.
export async function saveScenario(id, { name, category, description, data }) {
  const row = {
    name: name.trim(),
    category,
    description: description.trim() || null,
    data: serializeData(data),
  }
  if (id) {
    // .select('id') zeigt, ob wirklich eine Zeile geändert wurde (ohne Berechtigung ändert die Datenbank still nichts)
    const { data: rows, error } = await supabase.from('tactic_scenarios').update(row).eq('id', id).select('id')
    if (error) fail(error)
    if (!rows || rows.length === 0) {
      throw new Error('Speichern nicht möglich: Dir fehlt die Berechtigung, oder das Szenario existiert nicht mehr.')
    }
    return id
  }
  const { data: created, error } = await supabase.from('tactic_scenarios').insert(row).select('id').single()
  if (error) fail(error)
  return created.id
}

export async function deleteScenario(id) {
  const { data, error } = await supabase.from('tactic_scenarios').delete().eq('id', id).select('id')
  if (error) fail(error)
  if (!data || data.length === 0) {
    throw new Error('Löschen nicht möglich: Dir fehlt die Berechtigung, oder das Szenario existiert nicht mehr.')
  }
}
