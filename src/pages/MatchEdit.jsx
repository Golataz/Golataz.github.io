import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabaseConfigured } from '../lib/supabase.js'
import { listPlayers } from '../lib/players.js'
import { deleteMatch, fromLocalInput, getMatch, saveMatch, toLocalInput } from '../lib/matches.js'

// Zahlenfelder: leer zählt als 0. Gibt eine Zahl zurück oder null, wenn der Wert ungültig ist.
function parseCount(value, max) {
  const t = String(value).trim()
  if (t === '') return 0
  if (!/^\d+$/.test(t)) return null
  const n = Number(t)
  return n <= max ? n : null
}

const STAT_FIELDS = [
  { key: 'goals', label: 'Tore', max: 99 },
  { key: 'assists', label: 'Assists', max: 99 },
  { key: 'yellow_cards', label: 'Gelb', max: 2 },
  { key: 'red_cards', label: 'Rot', max: 1 },
  { key: 'fouls', label: 'Fouls', max: 99 },
]

function defaultKickoff() {
  const d = new Date()
  d.setHours(d.getHours() + 1, 0, 0, 0)
  return toLocalInput(d.toISOString())
}

const emptyRow = (playerId) => ({ player_id: playerId, goals: '0', assists: '0', yellow_cards: '0', red_cards: '0', fouls: '0' })

// Diese Seite ist nur für Admin und Trainer erreichbar (Schutz in App.jsx, echte Sicherheit in der Datenbank).
export default function MatchEdit() {
  const { id } = useParams()
  const isNew = !id
  const navigate = useNavigate()

  const [players, setPlayers] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [missing, setMissing] = useState(false)

  const [f, setF] = useState({
    played_at: defaultKickoff(), opponent: '', is_home: true, competition: '',
    status: 'planned', goals_for: '0', goals_against: '0', report: '', motm: '',
  })
  const [rows, setRows] = useState([])

  useEffect(() => {
    if (!supabaseConfigured) {
      setLoading(false)
      return
    }
    Promise.all([listPlayers(), isNew ? null : getMatch(id)])
      .then(([pl, data]) => {
        setPlayers(pl)
        if (!isNew) {
          if (!data) {
            setMissing(true)
            return
          }
          const m = data.match
          setF({
            played_at: toLocalInput(m.played_at), opponent: m.opponent, is_home: m.is_home,
            competition: m.competition ?? '', status: m.status,
            goals_for: String(m.goals_for ?? 0), goals_against: String(m.goals_against ?? 0),
            report: m.report ?? '', motm: m.man_of_match_id ?? '',
          })
          setRows(data.stats.map((s) => ({
            player_id: s.player_id, goals: String(s.goals), assists: String(s.assists),
            yellow_cards: String(s.yellow_cards), red_cards: String(s.red_cards), fouls: String(s.fouls),
          })))
        }
      })
      .catch((e) => setError('Daten konnten nicht geladen werden: ' + e.message))
      .finally(() => setLoading(false))
  }, [id, isNew])

  const playersById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players])
  const available = players.filter((p) => !rows.some((r) => r.player_id === p.id))
  const completed = f.status === 'completed'

  const set = (key) => (e) => setF((prev) => ({ ...prev, [key]: e.target.value }))
  const setRow = (playerId, key, value) =>
    setRows((prev) => prev.map((r) => (r.player_id === playerId ? { ...r, [key]: value } : r)))

  function changeStatus(e) {
    const next = e.target.value
    if (next === 'planned' && (rows.length > 0 || f.report.trim() || f.motm)) {
      if (!window.confirm('Beim Speichern als „geplant“ gehen Bericht, Spielerleistungen und Spieler des Spiels verloren. Fortfahren?')) return
    }
    setF((prev) => ({ ...prev, status: next }))
  }

  const goalsSum = rows.reduce((sum, r) => sum + (parseCount(r.goals, 99) ?? 0), 0)
  const goalsFor = parseCount(f.goals_for, 99)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')

    const opponent = f.opponent.trim()
    if (!f.played_at || Number.isNaN(new Date(f.played_at).getTime())) return setError('Bitte Datum und Uhrzeit angeben.')
    if (opponent.length < 1 || opponent.length > 60) return setError('Der Gegnername muss 1 bis 60 Zeichen lang sein.')
    if (f.competition.trim().length > 60) return setError('Der Wettbewerb darf höchstens 60 Zeichen lang sein.')

    const match = {
      played_at: fromLocalInput(f.played_at),
      opponent,
      is_home: f.is_home,
      competition: f.competition.trim() || null,
      status: f.status,
      goals_for: null, goals_against: null, report: null, man_of_match_id: null,
    }
    let stats = []

    if (completed) {
      const gf = parseCount(f.goals_for, 99)
      const ga = parseCount(f.goals_against, 99)
      if (gf === null || ga === null) return setError('Die Tore müssen Zahlen zwischen 0 und 99 sein.')
      if (f.report.length > 10000) return setError('Der Spielbericht ist zu lang (höchstens 10.000 Zeichen).')

      for (const r of rows) {
        const parsed = {}
        for (const field of STAT_FIELDS) {
          const v = parseCount(r[field.key], field.max)
          if (v === null) {
            const name = playersById.get(r.player_id)?.name ?? 'Spieler'
            return setError(`${name}: „${field.label}“ muss eine Zahl von 0 bis ${field.max} sein.`)
          }
          parsed[field.key] = v
        }
        stats.push({ player_id: r.player_id, ...parsed })
      }

      // Der Spieler des Spiels hat mitgespielt: Fehlt er in der Liste, tragen wir ihn mit Nullwerten ein.
      if (f.motm && !stats.some((s) => s.player_id === f.motm)) {
        stats.push({ player_id: f.motm, goals: 0, assists: 0, yellow_cards: 0, red_cards: 0, fouls: 0 })
      }

      match.goals_for = gf
      match.goals_against = ga
      match.report = f.report.trim() || null
      match.man_of_match_id = f.motm || null
    }

    setBusy(true)
    try {
      const savedId = await saveMatch(isNew ? null : id, match, stats)
      navigate('/ergebnisse/' + savedId)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  async function handleDelete() {
    if (!window.confirm(`Das Spiel gegen „${f.opponent}“ samt Bericht und Spielerleistungen wirklich löschen? Das kann nicht rückgängig gemacht werden.`)) return
    setBusy(true)
    try {
      await deleteMatch(id)
      navigate('/ergebnisse')
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  if (loading) return <p className="card">Lade …</p>
  if (!supabaseConfigured) return <p className="card">Supabase ist nicht verbunden.</p>
  if (missing) return <p className="card">Dieses Spiel gibt es nicht. <Link to="/ergebnisse">Zurück zu den Ergebnissen</Link></p>

  return (
    <section>
      <p><Link to={isNew ? '/ergebnisse' : '/ergebnisse/' + id} className="back-link">← Abbrechen</Link></p>
      <h2>{isNew ? 'Spiel hinzufügen' : 'Spiel bearbeiten'}</h2>

      <form onSubmit={handleSubmit} className="form">
        <div className="card form">
          <h3>Spieldaten</h3>
          <label>
            Datum und Uhrzeit
            <input type="datetime-local" value={f.played_at} onChange={set('played_at')} required />
          </label>
          <label>
            Gegner
            <input value={f.opponent} onChange={set('opponent')} maxLength={60} required />
          </label>
          <div className="form-row-2">
            <label>
              Heim oder Auswärts
              <select value={f.is_home ? 'home' : 'away'} onChange={(e) => setF((p) => ({ ...p, is_home: e.target.value === 'home' }))}>
                <option value="home">Heimspiel</option>
                <option value="away">Auswärtsspiel</option>
              </select>
            </label>
            <label>
              Status
              <select value={f.status} onChange={changeStatus}>
                <option value="planned">Geplant</option>
                <option value="completed">Abgeschlossen</option>
              </select>
            </label>
          </div>
          <label>
            Wettbewerb oder Spielmodus (optional)
            <input value={f.competition} onChange={set('competition')} maxLength={60} placeholder="z. B. Division 4, Freundschaftsspiel" />
          </label>
        </div>

        {completed && (
          <>
            <div className="card form">
              <h3>Ergebnis</h3>
              <div className="form-row-2">
                <label>
                  Unsere Tore
                  <input value={f.goals_for} onChange={set('goals_for')} inputMode="numeric" maxLength={2} required />
                </label>
                <label>
                  Tore des Gegners
                  <input value={f.goals_against} onChange={set('goals_against')} inputMode="numeric" maxLength={2} required />
                </label>
              </div>
            </div>

            <div className="card form">
              <h3>Spielbericht (optional)</h3>
              <label>
                Spielverlauf, besondere Ereignisse, Zusammenfassung
                <textarea className="report-input" value={f.report} onChange={set('report')} rows={8} maxLength={10000} />
              </label>
            </div>

            <div className="card form">
              <h3>Spielerleistungen</h3>
              <p className="muted">
                Füge die eingesetzten Spieler hinzu. Leere Felder zählen als 0.
                {goalsFor !== null && rows.length > 0 && (
                  <> Erfasste Torschützen: <strong className={goalsSum > goalsFor ? 'text-warn' : ''}>{goalsSum}</strong> von {goalsFor} Toren.</>
                )}
              </p>

              {rows.map((r) => {
                const p = playersById.get(r.player_id)
                return (
                  <div key={r.player_id} className="stat-row">
                    <div className="stat-row-head">
                      <strong>{p ? `${p.jersey_number} · ${p.name}` : 'Unbekannter Spieler'}</strong>
                      <button type="button" className="btn small danger" onClick={() => setRows((prev) => prev.filter((x) => x.player_id !== r.player_id))}>
                        Entfernen
                      </button>
                    </div>
                    <div className="stat-inputs">
                      {STAT_FIELDS.map((field) => (
                        <label key={field.key}>
                          {field.label}
                          <input
                            value={r[field.key]}
                            onChange={(e) => setRow(r.player_id, field.key, e.target.value)}
                            inputMode="numeric"
                            maxLength={2}
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                )
              })}

              {players.length === 0 ? (
                <p className="muted">Im Kader gibt es noch keine Spieler. Lege sie zuerst auf der <Link to="/kader">Kaderseite</Link> an.</p>
              ) : (
                <div className="stat-add">
                  <select value="" onChange={(e) => e.target.value && setRows((prev) => [...prev, emptyRow(e.target.value)])} disabled={available.length === 0}>
                    <option value="">＋ Spieler hinzufügen …</option>
                    {available.map((p) => (
                      <option key={p.id} value={p.id}>{p.jersey_number} · {p.name}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn small secondary"
                    disabled={available.length === 0}
                    onClick={() => setRows((prev) => [...prev, ...available.map((p) => emptyRow(p.id))])}
                  >
                    Alle Kaderspieler
                  </button>
                </div>
              )}
            </div>

            <div className="card form">
              <h3>Spieler des Spiels</h3>
              <label>
                Nur ein Spieler pro Spiel
                <select value={f.motm} onChange={set('motm')}>
                  <option value="">– keiner –</option>
                  {players.map((p) => (
                    <option key={p.id} value={p.id}>{p.jersey_number} · {p.name}</option>
                  ))}
                </select>
              </label>
              <p className="muted">Wer nicht in der Liste der Spielerleistungen steht, wird beim Speichern automatisch mit Nullwerten ergänzt.</p>
            </div>
          </>
        )}

        {error && <p className="notice error">{error}</p>}

        <div className="form-actions">
          {!isNew && (
            <button type="button" className="btn danger" onClick={handleDelete} disabled={busy} style={{ marginRight: 'auto' }}>
              Spiel löschen
            </button>
          )}
          <button className="btn" disabled={busy}>{busy ? 'Speichere …' : 'Speichern'}</button>
        </div>
      </form>
    </section>
  )
}
