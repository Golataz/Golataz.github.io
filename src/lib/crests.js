import { useEffect, useState } from 'react'
import { supabase, supabaseConfigured } from './supabase.js'

// Wappen liegen als Bilder auf einem öffentlichen EA-Server. Die Adresse besteht aus dieser Basis plus der
// Wappen-Kennung. Quelle: Community-Dokumentation (nicht offiziell). Sollte EA die Adresse ändern, genügt es,
// diese eine Zeile anzupassen. Ohne ladbares Bild zeigt die Website einfach kein Wappen an.
export const CREST_BASE = 'https://eafc24.content.easports.com/fifa/fltOnlineAssets/24B23FDE-7835-41C2-87A2-F453DFDB2E82/2024/fcweb/crests/256x256/l'

export const crestUrl = (id) => (id && /^\d{1,12}$/.test(String(id)) ? `${CREST_BASE}${id}.png` : null)

const EMPTY = { own: null, byMatch: new Map() }
let cache = null

// Lädt einmal pro Seitenaufruf: Wappen des eigenen Clubs und die Gegner-Wappen aller importierten Spiele.
// Fehlt etwas (zum Beispiel die Migration), bleibt es leer und die Website funktioniert wie vorher.
export function loadCrests() {
  if (!supabaseConfigured) return Promise.resolve(EMPTY)
  if (!cache) {
    cache = (async () => {
      const [s, m] = await Promise.all([
        supabase.from('ea_settings').select('own_crest').eq('id', 1).maybeSingle(),
        supabase.from('ea_matches').select('match_id, opponent_crest').not('match_id', 'is', null).not('opponent_crest', 'is', null),
      ])
      const byMatch = new Map()
      if (!m.error) m.data.forEach((r) => byMatch.set(r.match_id, r.opponent_crest))
      return { own: s.error ? null : (s.data?.own_crest ?? null), byMatch }
    })().catch(() => EMPTY)
  }
  return cache
}

export function useCrests() {
  const [crests, setCrests] = useState(EMPTY)
  useEffect(() => {
    let alive = true
    loadCrests().then((c) => alive && setCrests(c))
    return () => { alive = false }
  }, [])
  return crests
}
