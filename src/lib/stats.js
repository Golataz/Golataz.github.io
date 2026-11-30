import { supabase } from './supabase.js'
import { friendlyError } from './players.js'

// Supabase liefert pro Anfrage höchstens 1000 Zeilen. Diese Hilfsfunktion holt bei Bedarf Seite für Seite nach,
// damit die Statistik auch bei sehr vielen Spielen vollständig bleibt.
async function fetchAll(buildQuery) {
  const PAGE = 1000
  const all = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await buildQuery().range(from, from + PAGE - 1)
    if (error) throw new Error(friendlyError(error))
    all.push(...data)
    if (data.length < PAGE) return all
  }
}

// Rohdaten: nur abgeschlossene Spiele plus alle Spielerleistungen. Es werden keine Statistikwerte gespeichert,
// alles wird aus diesen Daten berechnet.
export async function loadStatsData() {
  const matches = await fetchAll(() =>
    supabase
      .from('matches')
      .select('id, played_at, opponent, is_home, competition, goals_for, goals_against, man_of_match_id')
      .eq('status', 'completed')
      .order('played_at', { ascending: false })
      .order('id')
  )
  const stats = await fetchAll(() =>
    supabase
      .from('match_player_stats')
      .select('match_id, player_id, goals, assists, yellow_cards, red_cards, fouls')
      .order('match_id')
      .order('player_id')
  )
  return { matches, stats }
}

// ---------- Teamstatistik ----------
export function computeTeamStats(matches) {
  const t = { games: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 }
  for (const m of matches) {
    t.games += 1
    t.goalsFor += m.goals_for
    t.goalsAgainst += m.goals_against
    if (m.goals_for > m.goals_against) t.wins += 1
    else if (m.goals_for < m.goals_against) t.losses += 1
    else t.draws += 1
  }
  t.goalDiff = t.goalsFor - t.goalsAgainst
  t.winRate = t.games > 0 ? (t.wins / t.games) * 100 : null
  return t
}

// ---------- Spielerstatistik ----------
// Jeder Spieler des Kaders bekommt eine Zeile, auch mit 0 Einsätzen.
// Ein Einsatz zählt, sobald der Spieler in den Spielerleistungen eines abgeschlossenen Spiels eingetragen ist.
export function computePlayerStats(players, matches, stats) {
  const completedIds = new Set(matches.map((m) => m.id))
  const rows = new Map(
    players.map((p) => [p.id, { player: p, games: 0, goals: 0, assists: 0, yellow: 0, red: 0, fouls: 0, motm: 0 }])
  )

  for (const s of stats) {
    const row = rows.get(s.player_id)
    if (!row || !completedIds.has(s.match_id)) continue
    row.games += 1
    row.goals += s.goals
    row.assists += s.assists
    row.yellow += s.yellow_cards
    row.red += s.red_cards
    row.fouls += s.fouls
  }

  for (const m of matches) {
    const row = m.man_of_match_id ? rows.get(m.man_of_match_id) : null
    if (row) row.motm += 1
  }

  return [...rows.values()]
}

// Rangliste: absteigend nach Wert. Gleiche Werte bekommen denselben Platz (1, 1, 3 …).
// Spieler mit Wert 0 stehen nicht in der Rangliste. Angezeigt werden die Plätze bis "limit".
export function buildRanking(rows, key, limit = 10) {
  const list = rows
    .filter((r) => r[key] > 0)
    .sort((a, b) => b[key] - a[key] || a.player.name.localeCompare(b.player.name, 'de'))
  return list
    .map((r) => ({ ...r, value: r[key], rank: 1 + list.filter((o) => o[key] > r[key]).length }))
    .filter((r) => r.rank <= limit)
}

// ---------- Einzelner Spieler ----------
// Alle Spiele eines Spielers, neueste zuerst
export function playerMatchLog(playerId, matches, stats) {
  const byMatch = new Map(matches.map((m) => [m.id, m]))
  return stats
    .filter((s) => s.player_id === playerId && byMatch.has(s.match_id))
    .map((s) => ({ match: byMatch.get(s.match_id), stat: s, isMotm: byMatch.get(s.match_id).man_of_match_id === playerId }))
    .sort((a, b) => b.match.played_at.localeCompare(a.match.played_at))
}

// ---------- Darstellung ----------
export function formatPercent(value) {
  if (value === null) return '–'
  return value.toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' %'
}

export function formatDiff(n) {
  return n > 0 ? '+' + n : String(n)
}
