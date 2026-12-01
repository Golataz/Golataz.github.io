import { supabase } from './supabase.js'
import { friendlyError } from './players.js'

// Ausgangswerte (manuell eingetragene Gesamtwerte) für Verein und Spieler.
// Alle Zahlen sind ganze Zahlen ohne künstliche Obergrenze (Datenbank: integer).

export const MAX_COUNT = 2000000000 // größter Wert, den eine Datenbank-Ganzzahl (integer) speichern kann

function fail(error) {
  if (error.code === '23514') throw new Error('Ein Wert ist nicht erlaubt. Bei Vereinswerten müssen Spiele = Siege + Unentschieden + Niederlagen sein.')
  throw new Error(friendlyError(error))
}

// Wenn die Migration noch nicht ausgeführt wurde, gibt es die Tabellen nicht. Dann arbeitet die Website wie vorher.
const isMissingTable = (error) => error?.code === '42P01' || error?.code === 'PGRST205'

export async function loadClubBaseline() {
  const { data, error } = await supabase.from('club_stats_baseline').select('*').eq('id', 1).maybeSingle()
  if (error) {
    if (isMissingTable(error)) return null
    fail(error)
  }
  return data
}

export async function loadPlayerBaselines() {
  const { data, error } = await supabase.from('player_stats_baseline').select('*')
  if (error) {
    if (isMissingTable(error)) return []
    fail(error)
  }
  return data
}

export async function saveClubBaseline(values, countsFromIso) {
  const row = { id: 1, ...values, counts_from: countsFromIso }
  const { data, error } = await supabase.from('club_stats_baseline').upsert(row, { onConflict: 'id' }).select('id')
  if (error) fail(error)
  if (!data || data.length === 0) throw new Error('Speichern nicht möglich: Dir fehlt die Berechtigung (nur Admins).')
}

export async function deleteClubBaseline() {
  const { data, error } = await supabase.from('club_stats_baseline').delete().eq('id', 1).select('id')
  if (error) fail(error)
  if (!data || data.length === 0) throw new Error('Löschen nicht möglich: Dir fehlt die Berechtigung, oder es gibt keine Ausgangswerte.')
}

// rows: [{ player_id, games, goals, assists, yellow_cards, red_cards, fouls, motm }]
export async function savePlayerBaselines(rows, countsFromIso) {
  if (rows.length === 0) return
  const payload = rows.map((r) => ({ ...r, counts_from: countsFromIso }))
  const { data, error } = await supabase.from('player_stats_baseline').upsert(payload, { onConflict: 'player_id' }).select('player_id')
  if (error) fail(error)
  if (!data || data.length !== rows.length) throw new Error('Nicht alle Spieler wurden gespeichert: Dir fehlt die Berechtigung (nur Admins).')
}

// ---------- Eingaben prüfen ----------
// Gibt eine Zahl zurück oder null, wenn der Text keine gültige ganze Zahl von 0 bis MAX_COUNT ist.
// Leer zählt als 0. Mehrstellige Zahlen (150, 1200 …) sind ausdrücklich erlaubt.
export function parseCount(value) {
  const t = String(value ?? '').trim()
  if (t === '') return 0
  if (!/^\d+$/.test(t)) return null
  const n = Number(t)
  return n <= MAX_COUNT ? n : null
}
