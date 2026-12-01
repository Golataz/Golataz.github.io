import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabaseConfigured } from '../lib/supabase.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { listScenarios } from '../lib/tactics.js'
import { TEMPLATES, getTemplate } from '../lib/tacticTemplates.js'
import { boardFromScenario, createSession, emptyBoard, listSessions } from '../lib/live.js'

const stamp = (iso) =>
  new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

const defaultName = () => 'Halbzeit ' + new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })

export default function LiveList() {
  const navigate = useNavigate()
  const { hasAnyRole } = useAuth()
  const isTrainer = hasAnyRole(['admin', 'trainer'])

  const [sessions, setSessions] = useState([])
  const [scenarios, setScenarios] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState(defaultName)
  const [editMode, setEditMode] = useState('all')
  const [start, setStart] = useState('empty') // empty | tpl:<id> | own:<id>

  useEffect(() => {
    if (!supabaseConfigured) { setLoading(false); return undefined }
    let alive = true
    listSessions()
      .then((s) => alive && setSessions(s))
      .catch((err) => alive && setError(err.message))
      .finally(() => alive && setLoading(false))
    if (isTrainer) listScenarios().then((s) => alive && setScenarios(s)).catch(() => {})
    return () => { alive = false }
  }, [isTrainer])

  const begin = async (e) => {
    e.preventDefault()
    if (!name.trim()) { setError('Bitte gib der Besprechung einen Namen.'); return }
    setBusy(true)
    setError('')
    try {
      let board = emptyBoard()
      if (start.startsWith('tpl:')) board = boardFromScenario(getTemplate(start.slice(4))?.data)
      if (start.startsWith('own:')) {
        const sc = scenarios.find((s) => s.id === start.slice(4))
        if (sc) board = boardFromScenario(sc.data)
      }
      const id = await createSession(name, editMode, board)
      navigate('/live/' + id)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  const active = sessions.filter((s) => s.status === 'active')
  const ended = sessions.filter((s) => s.status === 'ended')

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>Live-Taktikboard</h2>
          <p className="muted">Gemeinsame Besprechung in Echtzeit, zum Beispiel in der Halbzeit. Alle sehen und ändern dasselbe Feld.</p>
        </div>
        <Link to="/taktik" className="btn secondary">Gespeicherte Szenarien</Link>
      </div>

      {!supabaseConfigured && <p className="notice error">Supabase ist nicht verbunden.</p>}
      {error && <p className="notice error">{error}</p>}

      {isTrainer && supabaseConfigured && (
        <form className="card live-start" onSubmit={begin}>
          <h3>Neue Besprechung starten</h3>
          <div className="live-start-grid">
            <label className="field">
              <span>Name</span>
              <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="field">
              <span>Startpunkt</span>
              <select value={start} onChange={(e) => setStart(e.target.value)}>
                <option value="empty">Leeres Feld</option>
                <optgroup label="Vorlagen">
                  {TEMPLATES.map((t) => <option key={t.id} value={'tpl:' + t.id}>{t.name}</option>)}
                </optgroup>
                {scenarios.length > 0 && (
                  <optgroup label="Eigene Szenarien">
                    {scenarios.map((s) => <option key={s.id} value={'own:' + s.id}>{s.name}</option>)}
                  </optgroup>
                )}
              </select>
            </label>
            <label className="field">
              <span>Wer darf zeichnen?</span>
              <select value={editMode} onChange={(e) => setEditMode(e.target.value)}>
                <option value="all">Alle Teilnehmer</option>
                <option value="trainers">Nur Trainer und Admins</option>
              </select>
            </label>
          </div>
          <p className="muted">Das gewählte Szenario wird kopiert. Das Original bleibt unverändert.</p>
          <button className="btn" disabled={busy}>{busy ? 'Startet …' : 'Besprechung starten'}</button>
        </form>
      )}
      {!isTrainer && <p className="notice">Eine Besprechung starten dürfen nur Trainer und Admins. Du kannst hier laufenden Besprechungen beitreten.</p>}

      <h3>Laufende Besprechungen</h3>
      {loading && <p className="muted">Lade …</p>}
      {!loading && active.length === 0 && <p className="card">Gerade läuft keine Besprechung.</p>}
      <ul className="live-list">
        {active.map((s) => (
          <li key={s.id} className="card live-row">
            <div>
              <strong>{s.name}</strong>
              <div className="muted">Gestartet {stamp(s.created_at)} · {s.edit_mode === 'all' ? 'Alle dürfen zeichnen' : 'Nur Trainer zeichnen'}</div>
            </div>
            <Link to={'/live/' + s.id} className="btn">Beitreten</Link>
          </li>
        ))}
      </ul>

      {ended.length > 0 && (
        <>
          <h3>Beendet</h3>
          <ul className="live-list">
            {ended.map((s) => (
              <li key={s.id} className="card live-row">
                <div>
                  <strong>{s.name}</strong>
                  <div className="muted">Beendet {s.ended_at ? stamp(s.ended_at) : ''}</div>
                </div>
                <Link to={'/live/' + s.id} className="btn secondary">Ansehen</Link>
              </li>
            ))}
          </ul>
          <p className="muted">Beendete Besprechungen werden nach 3 Tagen automatisch gelöscht.</p>
        </>
      )}
    </div>
  )
}
