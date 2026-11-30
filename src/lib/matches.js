import { supabase } from './supabase.js'
import { friendlyError } from './players.js'

export const TEAM_NAME = 'Alle Lieben Tom'

const MATCH_COLUMNS = 'id, played_at, opponent, is_home, competition, status, goals_for, goals_against, report, man_of_match_id'
const STAT_COLUMNS = 'player_id, goals, assists, yellow_cards, red_cards, fouls'

// ---------- Fehler ----------
function fail(error) {
  if (error.code === '23505') throw new Error('Ein Spieler kann pro Spiel nur einmal vorkommen.')
  if (error.code === '23503') throw new Error('Ein ausgewählter Spieler existiert nicht mehr im Kader. Bitte lade die Seite neu.')
  if (error.code === '23514' || error.code === '22003') throw new Error('Ein Wert ist nicht erlaubt (zum Beispiel eine zu hohe Zahl). Bitte die Eingaben prüfen.')
  throw new Error(friendlyError(error))
}

// ---------- Datenbank ----------
export async function listMatches() {
  const { data, error } = await supabase.from('matches').select(MATCH_COLUMNS).order('played_at', { ascending: false })
  if (error) fail(error)
  return data
}

// Ein Spiel mit seinen Spielerleistungen. Gibt null zurück, wenn es das Spiel nicht gibt.
export async function getMatch(id) {
  const m = await supabase.from('matches').select(MATCH_COLUMNS).eq('id', id).maybeSingle()
  if (m.error) {
    if (m.error.code === '22P02') return null // ungültige ID in der Adresse
    fail(m.error)
  }
  if (!m.data) return null

  const s = await supabase.from('match_player_stats').select(STAT_COLUMNS).eq('match_id', id)
  if (s.error) fail(s.error)
  return { match: m.data, stats: s.data }
}

// Legt ein Spiel an (id = null) oder ändert es. Spiel und Spielerleistungen werden gemeinsam gespeichert.
export async function saveMatch(id, match, stats) {
  const { data, error } = await supabase.rpc('save_match', { p_match_id: id ?? null, p_match: match, p_stats: stats })
  if (error) fail(error)
  return data
}

export async function deleteMatch(id) {
  const { data, error } = await supabase.from('matches').delete().eq('id', id).select('id')
  if (error) fail(error)
  if (!data || data.length === 0) {
    throw new Error('Löschen nicht möglich: Dir fehlt die Berechtigung, oder das Spiel existiert nicht mehr.')
  }
}

// ---------- Darstellung ----------
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

export function formatDateTime(iso) {
  return (
    new Date(iso).toLocaleString('de-DE', {
      weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    }) + ' Uhr'
  )
}

// Wert für <input type="datetime-local"> aus einem Zeitstempel (in der Zeitzone des Browsers)
export function toLocalInput(iso) {
  const d = new Date(iso)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

export function fromLocalInput(value) {
  return new Date(value).toISOString()
}

export const OUTCOME_LABEL = { S: 'Sieg', U: 'Unentschieden', N: 'Niederlage' }

export function outcomeOf(goalsFor, goalsAgainst) {
  if (goalsFor > goalsAgainst) return 'S'
  if (goalsFor < goalsAgainst) return 'N'
  return 'U'
}

// Heimmannschaft steht wie im Fußball üblich links.
export function matchSides(m) {
  return m.is_home
    ? { home: TEAM_NAME, away: m.opponent, homeGoals: m.goals_for, awayGoals: m.goals_against, ownIsHome: true }
    : { home: m.opponent, away: TEAM_NAME, homeGoals: m.goals_against, awayGoals: m.goals_for, ownIsHome: false }
}
