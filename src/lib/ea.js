import { supabase } from './supabase.js'
import { friendlyError } from './players.js'

export const PLATFORMS = [
  { key: 'common-gen5', label: 'Konsole / PC (Crossplatform, aktuelle Generation)' },
  { key: 'nx', label: 'Nintendo Switch' },
]
export const MATCH_TYPES = [
  { key: 'leagueMatch', label: 'Liga-Spiele' },
  { key: 'playoffMatch', label: 'Playoff-Spiele' },
  { key: 'friendlyMatch', label: 'Freundschaftsspiele' },
]
export const matchTypeLabel = (key) => MATCH_TYPES.find((t) => t.key === key)?.label ?? key

export async function loadEaSettings() {
  const { data, error } = await supabase.from('ea_settings').select('*').eq('id', 1).maybeSingle()
  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205') return null // Migration noch nicht ausgeführt
    throw new Error(friendlyError(error))
  }
  return data
}

export async function saveEaSettings(values) {
  const { data, error } = await supabase.from('ea_settings').update(values).eq('id', 1).select('id')
  if (error) throw new Error(friendlyError(error))
  if (!data || data.length === 0) throw new Error('Speichern nicht möglich: Dir fehlt die Berechtigung (nur Admins).')
}

// Startet die Edge Function. action: 'sync' (abrufen und speichern) oder 'test' (nur abrufen und anzeigen)
export async function runEaSync(action) {
  const { data, error } = await supabase.functions.invoke('ea-sync', { body: { action } })
  if (error) {
    let msg = ''
    try {
      const body = await error.context?.json?.()
      msg = body?.error ?? ''
    } catch { /* keine Details verfügbar */ }
    if (!msg && /Failed to send|fetch/i.test(error.message ?? '')) {
      msg = 'Die Edge Function „ea-sync“ ist nicht erreichbar. Wurde sie deployt?'
    }
    throw new Error(msg || error.message || 'Synchronisation fehlgeschlagen.')
  }
  return data
}

export async function listEaMatches() {
  const { data, error } = await supabase
    .from('ea_matches')
    .select('ea_match_id, match_type, played_at, opponent_name, goals_for, goals_against, match_id, state, review_reason')
    .order('played_at', { ascending: false })
    .limit(30)
  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205') return []
    throw new Error(friendlyError(error))
  }
  return data
}

export async function resolveEaMatch(eaMatchId, action, matchId = null) {
  const { error } = await supabase.rpc('resolve_ea_match', { p_ea_match_id: eaMatchId, p_action: action, p_match_id: matchId })
  if (error) throw new Error(friendlyError(error))
}

export async function importEaItems(items) {
  const { data, error } = await supabase.rpc('admin_import_ea_matches', { p_items: items })
  if (error) throw new Error(friendlyError(error))
  return data
}

// Text für die Statusanzeige
export function formatSyncTime(iso) {
  if (!iso) return 'noch nie'
  return new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' Uhr'
}
