import { supabase } from './supabase.js'
import { friendlyError } from './players.js'
import { loadClubBaseline, loadPlayerBaselines } from './baselines.js'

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
  // Manuell eingetragene Ausgangswerte (Phase 8). Gibt es keine, wird wie bisher alles aus den Spielen berechnet.
  const [clubBaseline, playerBaselines] = await Promise.all([loadClubBaseline(), loadPlayerBaselines()])
  return { matches, stats, clubBaseline, playerBaselines }
}

// ---------- Teamstatistik ----------
// Ohne Ausgangswerte zählen alle abgeschlossenen Spiele. Mit Ausgangswerten gilt:
// Gesamtwert = Ausgangswert + Spiele ab dem Stichtag (counts_from). Frühere Spiele stecken schon im Ausgangswert
// und werden nicht noch einmal gezählt. Die Tordifferenz wird immer berechnet, nie gespeichert.
export function computeTeamStats(matches, baseline = null) {
  const cut = baseline ? new Date(baseline.counts_from).getTime() : -Infinity
  const fresh = { games: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 }
  let ignored = 0
  for (const m of matches) {
    if (new Date(m.played_at).getTime() < cut) { ignored += 1; continue }
    fresh.games += 1
    fresh.goalsFor += m.goals_for
    fresh.goalsAgainst += m.goals_against
    if (m.goals_for > m.goals_against) fresh.wins += 1
    else if (m.goals_for < m.goals_against) fresh.losses += 1
    else fresh.draws += 1
  }
  const base = baseline
    ? { games: baseline.games, wins: baseline.wins, draws: baseline.draws, losses: baseline.losses, goalsFor: baseline.goals_for, goalsAgainst: baseline.goals_against }
    : { games: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 }
  const t = {
    games: base.games + fresh.games,
    wins: base.wins + fresh.wins,
    draws: base.draws + fresh.draws,
    losses: base.losses + fresh.losses,
    goalsFor: base.goalsFor + fresh.goalsFor,
    goalsAgainst: base.goalsAgainst + fresh.goalsAgainst,
    manual: baseline ? base : null, // manuell eingetragener Anteil
    fromMatches: fresh, // aus Spielen berechneter Anteil
    countsFrom: baseline?.counts_from ?? null,
    ignoredBefore: ignored, // Spiele vor dem Stichtag (bereits in den Ausgangswerten)
  }
  t.goalDiff = t.goalsFor - t.goalsAgainst
  t.winRate = t.games > 0 ? (t.wins / t.games) * 100 : null
  return t
}

// ---------- Spielerstatistik ----------
// Jeder Spieler des Kaders bekommt eine Zeile, auch mit 0 Einsätzen.
// Ein Einsatz zählt, sobald der Spieler in den Spielerleistungen eines abgeschlossenen Spiels eingetragen ist.
// Hat ein Spieler Ausgangswerte, werden diese mit den Leistungen aus Spielen ab seinem Stichtag addiert.
// Spiele vor dem Stichtag werden nicht gezählt (sie stecken schon in den Ausgangswerten), also nie doppelt.
export function computePlayerStats(players, matches, stats, baselines = []) {
  const matchById = new Map(matches.map((m) => [m.id, m]))
  const baseByPlayer = new Map(baselines.map((b) => [b.player_id, b]))
  const cutOf = (playerId) => {
    const b = baseByPlayer.get(playerId)
    return b ? new Date(b.counts_from).getTime() : -Infinity
  }
  const rows = new Map(
    players.map((p) => {
      const b = baseByPlayer.get(p.id)
      return [
        p.id,
        {
          player: p,
          games: b?.games ?? 0, goals: b?.goals ?? 0, assists: b?.assists ?? 0,
          yellow: b?.yellow_cards ?? 0, red: b?.red_cards ?? 0, fouls: b?.fouls ?? 0, motm: b?.motm ?? 0,
          manual: b ?? null, // Ausgangswerte (oder null)
          countsFrom: b?.counts_from ?? null,
        },
      ]
    })
  )

  for (const s of stats) {
    const row = rows.get(s.player_id)
    const m = matchById.get(s.match_id)
    if (!row || !m) continue
    if (new Date(m.played_at).getTime() < cutOf(s.player_id)) continue
    row.games += 1
    row.goals += s.goals
    row.assists += s.assists
    row.yellow += s.yellow_cards
    row.red += s.red_cards
    row.fouls += s.fouls
  }

  for (const m of matches) {
    const row = m.man_of_match_id ? rows.get(m.man_of_match_id) : null
    if (row && new Date(m.played_at).getTime() >= cutOf(m.man_of_match_id)) row.motm += 1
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
export function playerMatchLog(playerId, matches, stats, countsFrom = null) {
  const cut = countsFrom ? new Date(countsFrom).getTime() : -Infinity
  const byMatch = new Map(matches.map((m) => [m.id, m]))
  return stats
    .filter((s) => s.player_id === playerId && byMatch.has(s.match_id))
    .map((s) => ({
      match: byMatch.get(s.match_id),
      stat: s,
      isMotm: byMatch.get(s.match_id).man_of_match_id === playerId,
      counted: new Date(byMatch.get(s.match_id).played_at).getTime() >= cut, // false = steckt schon in den Ausgangswerten
    }))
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
