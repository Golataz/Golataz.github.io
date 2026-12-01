import { useState } from 'react'
import { parseCount, savePlayerBaselines } from '../lib/baselines.js'
import { fromLocalInput, toLocalInput } from '../lib/matches.js'

const FIELDS = [
  { key: 'games', label: 'Einsätze', row: 'games' },
  { key: 'goals', label: 'Tore', row: 'goals' },
  { key: 'assists', label: 'Assists', row: 'assists' },
  { key: 'yellow_cards', label: 'Gelb', row: 'yellow' },
  { key: 'red_cards', label: 'Rot', row: 'red' },
  { key: 'fouls', label: 'Fouls', row: 'fouls' },
  { key: 'motm', label: '⭐ Spieler des Spiels', row: 'motm' },
]

// rows: Ergebnis von computePlayerStats (mit aktuellem Gesamtwert und Ausgangswerten)
export default function PlayerBaselineTable({ rows, onSaved }) {
  const firstBase = rows.find((r) => r.manual)
  const [vals, setVals] = useState(() =>
    Object.fromEntries(rows.map((r) => [r.player.id, Object.fromEntries(FIELDS.map((f) => [f.key, r.manual ? String(r.manual[f.key]) : '']))]))
  )
  const [from, setFrom] = useState(() => toLocalInput(firstBase?.countsFrom ?? new Date().toISOString()))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')

  const set = (id, key, value) => setVals((v) => ({ ...v, [id]: { ...v[id], [key]: value } }))

  const save = async (e) => {
    e.preventDefault()
    setError('')
    setOk('')
    if (!from) { setError('Bitte den Stichtag angeben.'); return }
    const out = []
    const bad = []
    for (const r of rows) {
      const input = vals[r.player.id]
      const anyText = FIELDS.some((f) => input[f.key].trim() !== '')
      if (!anyText && !r.manual) continue // nichts eingetragen: dieser Spieler wird weiter komplett aus den Spielen berechnet
      const row = { player_id: r.player.id }
      for (const f of FIELDS) {
        const n = parseCount(input[f.key])
        if (n === null) { bad.push(`${r.player.name} (${f.label})`); break }
        row[f.key] = n
      }
      out.push(row)
    }
    if (bad.length) { setError('Bitte nur ganze Zahlen ab 0 eingeben bei: ' + bad.slice(0, 5).join(', ') + (bad.length > 5 ? ' …' : '')); return }
    if (out.length === 0) { setError('Es wurden keine Werte eingetragen.'); return }
    setBusy(true)
    try {
      await savePlayerBaselines(out, fromLocalInput(from))
      setOk(`Gespeichert (${out.length} Spieler).`)
      await onSaved()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (rows.length === 0) return <div className="card"><h3>Spieler-Gesamtwerte</h3><p className="muted">Im Kader sind noch keine Spieler.</p></div>

  return (
    <div className="card">
      <h3>Spieler-Gesamtwerte</h3>
      <p className="muted">
        Trage die bisherigen Gesamtwerte jedes Spielers ein (auch dreistellige Zahlen). Leere Felder zählen als 0. Spieler, bei denen du
        gar nichts einträgst, werden weiter komplett aus den gespeicherten Spielen berechnet. Leistungen aus Spielen ab dem Stichtag kommen
        automatisch dazu, frühere Spiele werden nicht doppelt gezählt.
      </p>
      <form onSubmit={save}>
        <label className="stichtag">
          Neue Spielerleistungen zählen ab (Stichtag, gilt für alle gespeicherten Spieler)
          <input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>

        <div className="table-wrap">
          <table className="stats-table baseline-table">
            <thead>
              <tr>
                <th className="sticky-col left">Spieler</th>
                {FIELDS.map((f) => <th key={f.key}>{f.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.player.id}>
                  <td className="sticky-col left">
                    <span className="num">{r.player.jersey_number}</span> {r.player.name}
                    <br />
                    <span className="muted">
                      jetzt gesamt: {r.games} E · {r.goals} T · {r.assists} A · {r.motm} ⭐
                    </span>
                  </td>
                  {FIELDS.map((f) => (
                    <td key={f.key}>
                      <input
                        className={parseCount(vals[r.player.id][f.key]) === null ? 'bad' : ''}
                        value={vals[r.player.id][f.key]}
                        inputMode="numeric"
                        aria-label={`${r.player.name}: ${f.label}`}
                        onChange={(e) => set(r.player.id, f.key, e.target.value)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {error && <p className="notice error">{error}</p>}
        {ok && <p className="notice ok">{ok}</p>}
        <div className="form-actions">
          <button className="btn" disabled={busy}>{busy ? 'Speichert …' : 'Spielerwerte speichern'}</button>
        </div>
      </form>
    </div>
  )
}
