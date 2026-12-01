import { useEffect, useState } from 'react'
import { supabaseConfigured } from '../lib/supabase.js'
import { formatSyncTime, loadEaSettings } from '../lib/ea.js'

// Zeigt, wann zuletzt automatisch von EA synchronisiert wurde. Erscheint nur, wenn die Synchronisation eingerichtet ist.
// Admins sehen zusätzlich Fehlermeldungen, wenn die Synchronisation wiederholt fehlschlägt.
export default function SyncStatus({ admin = false, refreshKey = 0 }) {
  const [s, setS] = useState(null)

  useEffect(() => {
    if (!supabaseConfigured) return
    let alive = true
    loadEaSettings().then((row) => alive && setS(row)).catch(() => {})
    return () => { alive = false }
  }, [refreshKey])

  if (!s || !s.club_id || !s.enabled) return null
  const failing = s.consecutive_failures >= 3

  return (
    <>
      <p className="muted sync-line">
        🔄 Automatisch von EA aktualisiert · letzte erfolgreiche Synchronisation: {formatSyncTime(s.last_success_at)}
        {failing && !admin && ' (derzeit gestört, Ergebnisse können manuell eingetragen werden)'}
      </p>
      {admin && failing && (
        <p className="notice error">
          Die Synchronisation ist {s.consecutive_failures}-mal in Folge fehlgeschlagen. Letzter Fehler: {s.last_error ?? 'unbekannt'}
        </p>
      )}
    </>
  )
}
