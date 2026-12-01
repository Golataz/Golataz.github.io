import { useState } from 'react'
import { deleteClubBaseline, parseCount, saveClubBaseline } from '../lib/baselines.js'
import { formatDiff } from '../lib/stats.js'
import { fromLocalInput, toLocalInput } from '../lib/matches.js'

const FIELDS = [
  { key: 'wins', label: 'Siege', total: 'wins' },
  { key: 'draws', label: 'Unentschieden', total: 'draws' },
  { key: 'losses', label: 'Niederlagen', total: 'losses' },
  { key: 'goals_for', label: 'Erzielte Tore', total: 'goalsFor' },
  { key: 'goals_against', label: 'Gegentore', total: 'goalsAgainst' },
]

// Vereins-Gesamtwerte: Ausgangswerte eintragen, Stichtag festlegen, Zusammensetzung sehen
export default function ClubBaselineForm({ baseline, team, onSaved }) {
  const [v, setV] = useState(() => ({
    wins: String(baseline?.wins ?? 0), draws: String(baseline?.draws ?? 0), losses: String(baseline?.losses ?? 0),
    goals_for: String(baseline?.goals_for ?? 0), goals_against: String(baseline?.goals_against ?? 0),
  }))
  const [from, setFrom] = useState(() => toLocalInput(baseline?.counts_from ?? new Date().toISOString()))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')

  const parsed = Object.fromEntries(FIELDS.map((f) => [f.key, parseCount(v[f.key])]))
  const invalid = FIELDS.filter((f) => parsed[f.key] === null)
  const games = parsed.wins !== null && parsed.draws !== null && parsed.losses !== null ? parsed.wins + parsed.draws + parsed.losses : null
  const diff = parsed.goals_for !== null && parsed.goals_against !== null ? parsed.goals_for - parsed.goals_against : null

  const save = async (e) => {
    e.preventDefault()
    setError('')
    setOk('')
    if (invalid.length) { setError('Bitte nur ganze Zahlen ab 0 eingeben: ' + invalid.map((f) => f.label).join(', ')); return }
    if (!from) { setError('Bitte den Stichtag angeben.'); return }
    setBusy(true)
    try {
      await saveClubBaseline({ games, ...parsed }, fromLocalInput(from))
      setOk('Gespeichert.')
      await onSaved()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!window.confirm('Ausgangswerte entfernen? Danach werden die Vereinswerte wieder nur aus den gespeicherten Spielen berechnet.')) return
    setBusy(true)
    setError('')
    try {
      await deleteClubBaseline()
      setOk('Ausgangswerte entfernt.')
      await onSaved()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card">
      <h3>Vereins-Gesamtwerte</h3>
      <p className="muted">
        Trage hier einmal die bisherigen Gesamtwerte ein. Neue Spiele ab dem Stichtag werden automatisch dazugezählt. Spiele davor
        zählen nicht noch einmal (sie stecken schon in deinen Werten).
      </p>

      <div className="table-wrap">
        <table className="stats-table baseline-compare">
          <thead>
            <tr><th className="left">Wert</th><th>Manuell eingetragen</th><th>Aus neuen Spielen</th><th>Gesamt (Website)</th></tr>
          </thead>
          <tbody>
            <tr>
              <td className="left">Spiele</td>
              <td>{team.manual ? team.manual.games : '–'}</td><td>{team.fromMatches.games}</td><td><strong>{team.games}</strong></td>
            </tr>
            {FIELDS.map((f) => (
              <tr key={f.key}>
                <td className="left">{f.label}</td>
                <td>{team.manual ? team.manual[f.total] : '–'}</td><td>{team.fromMatches[f.total]}</td><td><strong>{team[f.total]}</strong></td>
              </tr>
            ))}
            <tr>
              <td className="left">Tordifferenz</td>
              <td>{team.manual ? formatDiff(team.manual.goalsFor - team.manual.goalsAgainst) : '–'}</td>
              <td>{formatDiff(team.fromMatches.goalsFor - team.fromMatches.goalsAgainst)}</td>
              <td><strong>{formatDiff(team.goalDiff)}</strong></td>
            </tr>
          </tbody>
        </table>
      </div>
      {team.manual && team.ignoredBefore > 0 && (
        <p className="muted">{team.ignoredBefore} gespeicherte Spiele liegen vor dem Stichtag und werden nicht gezählt, weil sie schon in den Ausgangswerten stecken.</p>
      )}

      <form className="form" onSubmit={save}>
        <h4>Ausgangswerte bearbeiten</h4>
        <div className="baseline-grid">
          {FIELDS.map((f) => (
            <label key={f.key} className={parsed[f.key] === null ? 'bad' : ''}>
              {f.label}
              <input value={v[f.key]} inputMode="numeric" onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />
            </label>
          ))}
          <label>
            Spiele <span className="muted">(= Siege + Unentschieden + Niederlagen)</span>
            <input value={games ?? '–'} readOnly tabIndex={-1} />
          </label>
          <label>
            Tordifferenz <span className="muted">(automatisch)</span>
            <input value={diff === null ? '–' : formatDiff(diff)} readOnly tabIndex={-1} />
          </label>
        </div>
        <label>
          Neue Spiele zählen ab (Stichtag)
          <input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} />
          <small className="muted">Spiele, die ab diesem Zeitpunkt gespielt wurden, kommen zu den Ausgangswerten dazu.</small>
        </label>
        {error && <p className="notice error">{error}</p>}
        {ok && <p className="notice ok">{ok}</p>}
        <div className="form-actions">
          {baseline && <button type="button" className="btn danger" onClick={remove} disabled={busy}>Ausgangswerte entfernen</button>}
          <button className="btn" disabled={busy}>{busy ? 'Speichert …' : 'Speichern'}</button>
        </div>
      </form>
    </div>
  )
}
