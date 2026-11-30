import { supabase } from './supabase.js'
import { friendlyError } from './players.js'

// Lädt die gespeicherte Aufstellung: { formation, version, entries: [{ slot, player_id }] }
export async function loadLineup() {
  // Reihenfolge ist wichtig: erst die Version, dann die Plätze lesen.
  // Hat sich dazwischen etwas geändert, ist unsere Version zu alt und das Speichern
  // meldet einen Konflikt, statt fremde Änderungen stillschweigend zu überschreiben.
  const settings = await supabase.from('lineup_settings').select('formation, version').eq('id', 1).single()
  if (settings.error) throw new Error(friendlyError(settings.error))

  const entries = await supabase.from('lineup_entries').select('slot, player_id')
  if (entries.error) throw new Error(friendlyError(entries.error))

  return { formation: settings.data.formation, version: settings.data.version, entries: entries.data }
}

// Speichert Formation und Startelf in einem Schritt. Gibt die neue Versionsnummer zurück.
// Bei einem Konflikt (ein anderer Trainer war schneller) hat der Fehler die Eigenschaft "conflict".
export async function saveLineup(expectedVersion, formation, entries) {
  const { data, error } = await supabase.rpc('save_lineup', {
    p_expected_version: expectedVersion,
    p_formation: formation,
    p_entries: entries,
  })

  if (error) {
    if ((error.message ?? '').includes('LINEUP_CONFLICT')) {
      const err = new Error('Ein anderer Trainer hat die Aufstellung inzwischen geändert.')
      err.conflict = true
      throw err
    }
    if (error.code === '23503') {
      throw new Error('Ein Spieler existiert nicht mehr im Kader. Bitte lade die Seite neu.')
    }
    if (error.code === '23505') {
      throw new Error('Ein Spieler kann nur einen Platz in der Startelf belegen.')
    }
    throw new Error(friendlyError(error))
  }
  return data
}
