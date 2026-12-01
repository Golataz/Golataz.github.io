// Supabase Edge Function "ea-sync": holt neue Pro-Clubs-Spiele von EA und speichert sie in unserer Datenbank.
//
// Aufruf:
//  - automatisch durch den Zeitplan (pg_cron) mit dem Header  x-cron-secret
//  - manuell durch einen eingeloggten Admin (Button auf der Verwaltungsseite)
// Body: { "action": "sync" }  oder  { "action": "test" }  (test = nur abrufen und anzeigen, nichts speichern)
//
// WICHTIG zur EA-Schnittstelle: Sie ist inoffiziell und nicht dokumentiert. Nur Adresse, Parameter und
// matchType-Werte sind durch Community-Projekte belegt. Die Feldnamen der Antwort (matchId, timestamp,
// clubs.<id>.goals ...) stammen aus Community-Beobachtungen und sind für FC 27 nicht bestätigt.
// Deshalb prüft diese Funktion jedes Spiel streng und importiert nichts, was sie nicht eindeutig lesen kann.
// Die Funktion braucht in den Einstellungen "Enforce JWT verification" = AUS (wir prüfen selbst).

import { createClient } from 'npm:@supabase/supabase-js@2'

const EA_URL = 'https://proclubs.ea.com/api/fc/clubs/matches'
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

class EaError extends Error {}

async function fetchMatches(platform: string, clubId: string, matchType: string): Promise<unknown[]> {
  const url = `${EA_URL}?${new URLSearchParams({ platform, clubIds: clubId, matchType, maxResultCount: '10' })}`
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 15000)
  let res: Response
  try {
    res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        // EA lehnt Anfragen ohne browserähnliche Kopfzeilen ab (laut Community-Berichten)
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'application/json',
        'Accept-Language': 'de-DE,de;q=0.9,en;q=0.8',
        Origin: 'https://www.ea.com',
        Referer: 'https://www.ea.com/',
      },
    })
  } catch {
    throw new EaError('EA ist nicht erreichbar (Zeitüberschreitung oder Verbindungsfehler).')
  } finally {
    clearTimeout(timer)
  }
  if (res.status === 403) throw new EaError('EA lehnt Abrufe von diesem Server ab (HTTP 403). Das ist eine bekannte Einschränkung bei Server-Abrufen.')
  if (res.status === 400) throw new EaError('EA lehnt die Anfrage ab (HTTP 400). Bitte Club-ID und Plattform prüfen.')
  if (res.status === 404) throw new EaError('EA kennt diese Adresse nicht (HTTP 404). Die Schnittstelle könnte sich geändert haben.')
  if (!res.ok) throw new EaError(`EA antwortet mit einem Fehler (HTTP ${res.status}).`)
  let data: unknown
  try {
    data = await res.json()
  } catch {
    throw new EaError('EA hat keine lesbaren Daten geliefert (kein JSON).')
  }
  if (!Array.isArray(data)) throw new EaError('Unerwartetes Antwortformat von EA (keine Liste von Spielen).')
  return data
}

function crestId(c: any): string | null {
  // Laut Community-Quellen steht die Wappen-Kennung in TEAM (bei eigenen Wappen = crestAssetId, sonst teamId)
  const v = c?.TEAM ?? c?.details?.customKit?.crestAssetId ?? c?.details?.teamId
  const s = String(v ?? '').trim()
  return /^\d{1,12}$/.test(s) ? s : null
}

// Liest ein Spiel. Gibt null zurück, wenn eine nötige Angabe fehlt oder nicht eindeutig ist (dann wird NICHT geraten).
// Dieselbe Logik steht in src/lib/eaParse.js (für den manuellen Import).
// deno-lint-ignore no-explicit-any
function parseMatch(m: any, clubId: string, matchType: string) {
  if (!m || typeof m !== 'object') return null
  const matchId = m.matchId != null ? String(m.matchId).trim() : ''
  const ts = Number(m.timestamp)
  const clubs = m.clubs
  if (!matchId || !Number.isFinite(ts) || ts <= 0 || !clubs || typeof clubs !== 'object') return null
  const own = clubs[clubId]
  const oppIds = Object.keys(clubs).filter((k) => k !== clubId)
  if (!own || oppIds.length !== 1) return null
  const opp = clubs[oppIds[0]]
  const gf = Number(own.goals)
  const ga = Number(opp?.goals)
  if (!Number.isInteger(gf) || !Number.isInteger(ga) || gf < 0 || ga < 0 || gf > 99 || ga > 99) return null
  // Gegenprobe, falls EA die Gegentore auch beim eigenen Verein mitliefert
  if (own.goalsAgainst != null && Number(own.goalsAgainst) !== ga) return null
  const playedMs = ts > 1e12 ? ts : ts * 1000 // Sekunden (üblich) oder Millisekunden
  const name = String(opp?.details?.name ?? opp?.name ?? '').trim()
  return {
    ea_match_id: matchId,
    match_type: matchType,
    played_at: new Date(playedMs).toISOString(),
    opponent_club_id: oppIds[0],
    opponent_name: name || `Club ${oppIds[0]}`,
    opponent_crest: crestId(opp),
    own_crest: crestId(own),
    own_club_name: String(own?.details?.name ?? '').trim() || null,
    goals_for: gf,
    goals_against: ga,
    raw: m,
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Nur POST erlaubt.' }, 405)

  const url = Deno.env.get('SUPABASE_URL')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const db = createClient(url, serviceKey, { auth: { persistSession: false } })

  // ---- Wer ruft auf? Zeitplan (Geheimnis) oder eingeloggter Admin ----
  let trigger: 'cron' | 'admin'
  const cronSecret = Deno.env.get('CRON_SECRET') ?? ''
  const given = req.headers.get('x-cron-secret') ?? ''
  if (cronSecret && given && safeEqual(given, cronSecret)) {
    trigger = 'cron'
  } else {
    const auth = req.headers.get('Authorization') ?? ''
    if (!auth.startsWith('Bearer ')) return json({ error: 'Nicht angemeldet.' }, 401)
    const userClient = createClient(url, anonKey, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } })
    const { data: u } = await userClient.auth.getUser()
    if (!u?.user) return json({ error: 'Nicht angemeldet.' }, 401)
    const { data: isAdmin } = await userClient.rpc('has_role', { _role: 'admin' })
    if (!isAdmin) return json({ error: 'Nur Admins dürfen synchronisieren.' }, 403)
    trigger = 'admin'
  }

  let action = 'sync'
  try {
    const body = await req.json()
    if (body?.action === 'test') action = 'test'
  } catch { /* leerer Body = sync */ }

  const { data: s, error: sErr } = await db.from('ea_settings').select('*').eq('id', 1).single()
  if (sErr || !s) {
    const detail = sErr ? `${sErr.code ?? ''} ${sErr.message}`.trim() : 'keine Zeile mit id = 1'
    return json({ error: `EA-Einstellungen konnten nicht gelesen werden (${detail}). Wurde die SQL-Migration 07 und der Rechte-Nachtrag 09 ausgeführt?` }, 500)
  }

  if (trigger === 'cron' && !s.enabled) return json({ skipped: 'Automatische Synchronisation ist ausgeschaltet.' })
  if (!s.club_id) return json({ error: 'Es ist noch keine EA-Club-ID eingetragen.' }, 400)

  // Anfragen begrenzen: Zeitplan höchstens alle 10 Minuten, Admin-Button höchstens alle 60 Sekunden
  if (s.last_attempt_at && action === 'sync') {
    const age = Date.now() - new Date(s.last_attempt_at).getTime()
    const min = trigger === 'cron' ? 10 * 60_000 : 60_000
    if (age < min) return json({ skipped: trigger === 'cron' ? 'Letzter Abruf ist noch zu frisch.' : 'Bitte warte eine Minute zwischen zwei Abrufen.' }, trigger === 'cron' ? 200 : 429)
  }

  try {
    const items: ReturnType<typeof parseMatch>[] = []
    const report: Record<string, { fetched: number; readable: number }> = {}
    const sample: Record<string, unknown> = {}
    let unreadable = 0

    for (const [i, type] of (s.match_types as string[]).entries()) {
      if (i > 0) await sleep(1500) // zwischen zwei Abrufen kurz warten
      const list = await fetchMatches(s.platform, s.club_id, type)
      let readable = 0
      for (const m of list) {
        const p = parseMatch(m, s.club_id, type)
        if (p) { items.push(p); readable++ } else unreadable++
      }
      report[type] = { fetched: list.length, readable }
      if (action === 'test' && list.length > 0) {
        // deno-lint-ignore no-explicit-any
        const first = list[0] as any
        sample[type] = {
          matchKeys: Object.keys(first ?? {}),
          clubIds: Object.keys(first?.clubs ?? {}),
          clubKeys: Object.keys(first?.clubs?.[s.club_id] ?? {}),
          parsed: items.length ? { ...items[items.length - 1], raw: undefined } : null,
        }
      }
    }

    const total = Object.values(report).reduce((a, r) => a + r.fetched, 0)
    if (total > 0 && items.length === 0) {
      throw new EaError('Die Spiele von EA konnten nicht gelesen werden: Das Antwortformat passt nicht zu den erwarteten Feldern. Es wurde nichts importiert.')
    }

    if (action === 'test') return json({ ok: true, test: true, report, unreadable, sample })

    let result = { imported: 0, linked: 0, review: 0, skipped: 0 }
    if (items.length > 0) {
      const { data, error } = await db.rpc('ea_apply_matches', { p_items: items })
      if (error) throw new Error('Speichern fehlgeschlagen: ' + error.message)
      result = data
    }
    await db.rpc('ea_record_sync', { p_ok: true, p_error: null, p_imported: result.imported + result.linked })
    return json({ ok: true, report, unreadable, ...result })
  } catch (e) {
    const msg = e instanceof EaError ? e.message : 'Synchronisation fehlgeschlagen: ' + (e instanceof Error ? e.message : String(e))
    if (action === 'sync') await db.rpc('ea_record_sync', { p_ok: false, p_error: msg, p_imported: 0 })
    return json({ ok: false, error: msg }, 502)
  }
})
