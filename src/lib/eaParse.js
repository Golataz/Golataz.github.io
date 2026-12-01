// Liest Spiele aus der JSON-Antwort von EA (für den manuellen Import, wenn der automatische Abruf blockiert wird).
// Dieselbe Logik wie in supabase/functions/ea-sync/index.ts. Es wird nichts geraten:
// Ein Spiel, das nicht eindeutig lesbar ist, wird nicht übernommen.

export function parseEaMatches(text, clubId, matchType) {
  let payload
  try {
    payload = JSON.parse(text)
  } catch {
    throw new Error('Das ist kein gültiges JSON. Kopiere die komplette Antwort der EA-Adresse.')
  }
  if (!Array.isArray(payload)) throw new Error('Unerwartetes Format: Erwartet wird eine Liste von Spielen.')

  const items = []
  let unreadable = 0
  for (const m of payload) {
    const p = parseOne(m, String(clubId), matchType)
    if (p) items.push(p)
    else unreadable += 1
  }
  if (payload.length > 0 && items.length === 0) {
    throw new Error('Kein Spiel konnte gelesen werden. Prüfe Club-ID und Spielart, oder das Format von EA hat sich geändert.')
  }
  return { items, unreadable, total: payload.length }
}

function crestId(c) {
  // Laut Community-Quellen steht die Wappen-Kennung in TEAM (bei eigenen Wappen = crestAssetId, sonst teamId)
  const v = c?.TEAM ?? c?.details?.customKit?.crestAssetId ?? c?.details?.teamId
  const s = String(v ?? '').trim()
  return /^\d{1,12}$/.test(s) ? s : null
}

function parseOne(m, clubId, matchType) {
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
  if (own.goalsAgainst != null && Number(own.goalsAgainst) !== ga) return null
  const playedMs = ts > 1e12 ? ts : ts * 1000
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
