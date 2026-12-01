import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext.jsx'
import { listPlayers } from '../lib/players.js'
import { FORMATIONS, FORMATION_KEYS } from '../lib/formations.js'
import { ARROW_TYPES, MAX_ARROWS, MAX_MARKERS, listScenarios, saveScenario, uid } from '../lib/tactics.js'
import { TEMPLATES, getTemplate } from '../lib/tacticTemplates.js'
import { MAX_NOTE, applyFormation, boardFromScenario, boardToScenarioData, deleteSession, endSession, setEditMode } from '../lib/live.js'
import { useLiveBoard } from '../lib/useLiveBoard.js'
import { TacticsBoard } from '../components/TacticsPitch.jsx'

const initials = (name) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('').slice(0, 3)

const STATUS_TEXT = { loading: 'Verbinde …', connected: 'Verbunden', reconnecting: 'Verbindung wird wiederhergestellt …' }

export default function LiveBoard() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, hasAnyRole } = useAuth()
  const live = useLiveBoard(id, user, hasAnyRole)
  const { session, board, note, status, online, canEdit, isTrainer, apply } = live

  const [squad, setSquad] = useState([])
  const [scenarios, setScenarios] = useState([])
  const [mode, setMode] = useState('select')
  const [selected, setSelected] = useState(null)
  const [pick, setPick] = useState('')
  const [load, setLoad] = useState('')
  const [saveName, setSaveName] = useState('')
  const [notice, setNotice] = useState('')
  const [ok, setOk] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    listPlayers().then((p) => alive && setSquad(p)).catch(() => alive && setNotice('Der Kader konnte nicht geladen werden. Platzhalter funktionieren trotzdem.'))
    if (isTrainer) listScenarios().then((s) => alive && setScenarios(s)).catch(() => {})
    return () => { alive = false }
  }, [isTrainer])

  useEffect(() => { if (session && !saveName) setSaveName(session.name) }, [session]) // eslint-disable-line react-hooks/exhaustive-deps

  // Entf-Taste löscht die Auswahl
  const removeSelected = () => {
    if (!selected) return
    apply((b) => selected.kind === 'marker'
      ? { ...b, players: b.players.filter((p) => p.id !== selected.id) }
      : { ...b, arrows: b.arrows.filter((a) => a.id !== selected.id) })
    setSelected(null)
  }
  useEffect(() => {
    if (!canEdit) return undefined
    const handler = (e) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return
      if (!selected) return
      e.preventDefault()
      removeSelected()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }) // läuft bei jedem Render, damit immer der aktuelle Stand benutzt wird

  const run = async (fn) => {
    setBusy(true)
    setNotice('')
    setOk('')
    try { await fn() } catch (err) { setNotice(err.message) } finally { setBusy(false) }
  }

  if (live.gone) {
    return (
      <div>
        <Link to="/live" className="back-link">← Zu den Besprechungen</Link>
        <p className="notice warn">Diese Besprechung gibt es nicht (mehr). Sie wurde gelöscht oder der Link ist ungültig.</p>
      </div>
    )
  }
  if (!session) {
    return (
      <div>
        <Link to="/live" className="back-link">← Zu den Besprechungen</Link>
        {live.error ? <p className="notice error">{live.error}</p> : <p className="muted">Lade Besprechung …</p>}
      </div>
    )
  }

  const ended = session.status === 'ended'
  const onBoard = new Set(board.players.map((p) => p.playerId).filter(Boolean))
  const free = squad.filter((p) => !onBoard.has(p.id)).sort((a, b) => a.jersey_number - b.jersey_number)
  const selMarker = selected?.kind === 'marker' ? board.players.find((p) => p.id === selected.id) : null
  const selArrow = selected?.kind === 'arrow' ? board.arrows.find((a) => a.id === selected.id) : null

  const defaultY = board.view === 'attack' ? 0.3 : 0.6
  const spot = () => {
    const n = board.players.length
    return { x: Math.min(0.9, 0.2 + (n % 8) * 0.09), y: defaultY + (Math.floor(n / 8) % 3) * 0.05 }
  }
  const room = () => {
    if (board.players.length >= MAX_MARKERS) { setNotice('Es sind höchstens ' + MAX_MARKERS + ' Spieler und Marker möglich.'); return false }
    return true
  }
  const addMarker = (m) => {
    if (!room()) return
    apply((b) => ({ ...b, players: [...b.players, { id: uid(), playerId: null, ...m, ...spot() }] }))
  }
  const addSquadPlayer = (playerId) => {
    setPick('')
    const p = squad.find((s) => s.id === playerId)
    if (p) addMarker({ kind: 'own', playerId: p.id, label: initials(p.name) })
  }
  const addSimple = (kind) => {
    if (kind === 'ball' && board.players.some((p) => p.kind === 'ball')) { setNotice('Es gibt schon einen Ball auf dem Feld.'); return }
    addMarker({ kind, label: kind === 'opp' ? 'G' : kind === 'own' ? String(board.players.filter((p) => p.kind === 'own').length + 1) : '' })
  }
  const updateMarker = (patch) => apply((b) => ({ ...b, players: b.players.map((p) => (p.id === selMarker.id ? { ...p, ...patch } : p)) }))
  const assign = (playerId) => {
    if (!playerId) return updateMarker({ playerId: null })
    const p = squad.find((s) => s.id === playerId)
    updateMarker({ playerId, label: p ? initials(p.name) : selMarker.label })
  }

  const chooseFormation = (key) => {
    if (!key) return
    if (!board.players.some((p) => p.kind === 'own')) { setNotice('Füge zuerst eigene Spieler oder Platzhalter hinzu.'); return }
    apply((b) => applyFormation(b, FORMATIONS[key]))
  }

  const loadStart = () => {
    if (!load) return
    let data = null
    if (load.startsWith('tpl:')) data = getTemplate(load.slice(4))?.data
    if (load.startsWith('own:')) data = scenarios.find((s) => s.id === load.slice(4))?.data
    if (!data) return
    if ((board.players.length > 0 || board.arrows.length > 0) && !window.confirm('Das aktuelle Board wird für alle durch dieses Szenario ersetzt. Das Original bleibt unverändert. Fortfahren?')) return
    apply(boardFromScenario(data))
    setSelected(null)
    setLoad('')
  }

  const clearArrows = () => {
    if (board.arrows.length === 0) return
    if (!window.confirm('Alle Pfeile für alle Teilnehmer entfernen?')) return
    apply((b) => ({ ...b, arrows: [] }))
    setSelected(null)
  }

  const copyLink = async () => {
    const url = window.location.origin + window.location.pathname + '#/live/' + id
    try {
      await navigator.clipboard.writeText(url)
      setOk('Link kopiert. Schick ihn deinem Team.')
    } catch {
      window.prompt('Link zum Kopieren:', url)
    }
  }

  const finish = () => run(async () => {
    if (!window.confirm('Besprechung für alle beenden? Danach kann niemand mehr zeichnen.')) return
    await endSession(id)
    setOk('Besprechung beendet.')
  })
  const remove = () => run(async () => {
    if (!window.confirm('Besprechung endgültig löschen? Alle sehen sie dann nicht mehr.')) return
    await live.announceClosed()
    await deleteSession(id)
    navigate('/live', { replace: true })
  })
  const toggleEditMode = () => run(async () => {
    await setEditMode(id, session.edit_mode === 'all' ? 'trainers' : 'all')
  })
  const saveAsScenario = () => run(async () => {
    const name = saveName.trim()
    if (!name) throw new Error('Bitte gib einen Namen für das Szenario an.')
    if (name.length > 60) throw new Error('Der Name darf höchstens 60 Zeichen lang sein.')
    const newId = await saveScenario(null, { name, category: 'custom', description: note, data: boardToScenarioData(board) })
    setOk('Als Szenario gespeichert.')
    if (window.confirm('Gespeichert. Szenario jetzt öffnen? (Die Live-Besprechung wird dabei verlassen.)')) navigate('/taktik/szenario/' + newId)
  })

  const modeHint = mode === 'select'
    ? 'Spieler ziehen zum Verschieben. Antippen wählt Spieler oder Pfeil aus.'
    : 'Auf dem Feld von Start nach Ende ziehen. Zum Verschieben wieder auf „Bewegen“ wechseln.'

  const readOnlyReason = ended
    ? 'Diese Besprechung ist beendet. Du kannst sie nur ansehen.'
    : !canEdit
      ? 'In dieser Besprechung zeichnen nur Trainer und Admins. Du siehst alle Änderungen live.'
      : ''

  return (
    <div>
      <Link to="/live" className="back-link">← Zu den Besprechungen</Link>
      <div className="page-head">
        <div>
          <h2>{session.name}</h2>
          <p className="muted">
            {ended ? 'Beendet' : 'Läuft'} · {session.edit_mode === 'all' ? 'Alle dürfen zeichnen' : 'Nur Trainer zeichnen'}
          </p>
        </div>
        <div className="live-status" role="status" aria-live="polite">
          <span className={'live-dot ' + status} aria-hidden="true" />
          <span>{STATUS_TEXT[status]}</span>
          <span className="muted">· {online} online</span>
          {status === 'reconnecting' && <button className="btn small secondary" onClick={live.reconnect}>Neu verbinden</button>}
        </div>
      </div>

      {readOnlyReason && <p className="notice">{readOnlyReason}</p>}
      {live.error && <p className="notice error">{live.error}</p>}
      {live.writeError && (
        <p className="notice error">
          Änderung nicht gespeichert: {live.writeError} <button className="btn small secondary" onClick={live.clearWriteError}>OK</button>
        </p>
      )}
      {notice && <p className="notice error">{notice}</p>}
      {ok && <p className="notice ok">{ok}</p>}

      <div className="tb-layout">
        <div className="tb-main">
          {canEdit && (
            <div className="tb-toolbar" role="toolbar" aria-label="Werkzeuge">
              <button className={'chip' + (mode === 'select' ? ' on' : '')} onClick={() => setMode('select')}>✋ Bewegen</button>
              {Object.entries(ARROW_TYPES).map(([key, t]) => (
                <button key={key} className={'chip' + (mode === key ? ' on' : '')} onClick={() => { setMode(key); setSelected(null) }}>
                  <span className="swatch" style={{ background: t.color }} /> {t.label}
                </button>
              ))}
            </div>
          )}

          <div className="tb-board">
            <TacticsBoard
              data={board}
              players={squad}
              editable={canEdit}
              mode={mode}
              selected={selected}
              onChange={apply}
              onSelect={setSelected}
              onNotice={setNotice}
              onDragStart={live.dragStart}
              onDragEnd={live.dragEnd}
            />
          </div>

          {canEdit && <p className="muted tb-hint">{modeHint}</p>}
          <div className="tb-legend">
            {Object.entries(ARROW_TYPES).map(([key, t]) => (
              <span key={key}><span className="swatch" style={{ background: t.color }} /> {t.label}</span>
            ))}
          </div>

          {canEdit && (
            <div className="tb-actions">
              <button className="btn small secondary" onClick={removeSelected} disabled={!selected}>Auswahl löschen</button>
              <button className="btn small secondary" onClick={clearArrows} disabled={board.arrows.length === 0}>Alle Pfeile löschen</button>
              <button className="btn small secondary" onClick={() => apply((b) => ({ ...b, view: b.view === 'full' ? 'attack' : 'full' }))}>
                {board.view === 'full' ? 'Nur Angriffshälfte' : 'Ganzes Feld'}
              </button>
            </div>
          )}
        </div>

        <aside className="tb-side">
          <section className="card tb-panel">
            <h3>Besprechung</h3>
            <div className="tb-actions">
              <button className="btn small" onClick={copyLink}>🔗 Link kopieren</button>
              {isTrainer && !ended && (
                <>
                  <button className="btn small secondary" onClick={toggleEditMode} disabled={busy}>
                    {session.edit_mode === 'all' ? 'Nur Trainer zeichnen lassen' : 'Alle zeichnen lassen'}
                  </button>
                  <button className="btn small danger" onClick={finish} disabled={busy}>Besprechung beenden</button>
                </>
              )}
              {isTrainer && ended && <button className="btn small danger" onClick={remove} disabled={busy}>Besprechung löschen</button>}
            </div>
            <p className="muted">Änderungen sind sofort für alle sichtbar und werden nicht dauerhaft als Szenario gespeichert.</p>
          </section>

          {canEdit && (
            <section className="card tb-panel">
              <h3>Spieler hinzufügen</h3>
              <select value={pick} onChange={(e) => addSquadPlayer(e.target.value)} disabled={free.length === 0}>
                <option value="">{free.length === 0 ? 'Alle Kaderspieler sind auf dem Feld' : 'Kaderspieler wählen …'}</option>
                {free.map((p) => <option key={p.id} value={p.id}>{p.jersey_number} · {p.name} ({p.player_position})</option>)}
              </select>
              <div className="tb-actions">
                <button className="btn small secondary" onClick={() => addSimple('own')}>＋ Platzhalter</button>
                <button className="btn small secondary" onClick={() => addSimple('opp')}>＋ Gegner</button>
                <button className="btn small secondary" onClick={() => addSimple('ball')}>＋ Ball</button>
              </div>
              <label className="field">
                <span>Formation anwenden</span>
                <select value="" onChange={(e) => chooseFormation(e.target.value)}>
                  <option value="">Formation wählen …</option>
                  {FORMATION_KEYS.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
              </label>
              <p className="muted">{board.players.length}/{MAX_MARKERS} Marker · {board.arrows.length}/{MAX_ARROWS} Pfeile</p>
            </section>
          )}

          {canEdit && selMarker && (
            <section className="card tb-panel">
              <h3>Ausgewählt: {selMarker.kind === 'ball' ? 'Ball' : selMarker.kind === 'opp' ? 'Gegner' : 'Spieler'}</h3>
              {selMarker.kind === 'own' && (
                <label className="field">
                  <span>Kaderspieler</span>
                  <select value={selMarker.playerId ?? ''} onChange={(e) => assign(e.target.value)}>
                    <option value="">Platzhalter (kein Kaderspieler)</option>
                    {squad.filter((p) => p.id === selMarker.playerId || !onBoard.has(p.id)).map((p) => (
                      <option key={p.id} value={p.id}>{p.jersey_number} · {p.name}</option>
                    ))}
                  </select>
                </label>
              )}
              {selMarker.kind !== 'ball' && (
                <label className="field">
                  <span>Kurzname (max. 3 Zeichen)</span>
                  <input value={selMarker.label} maxLength={3} onChange={(e) => updateMarker({ label: e.target.value.slice(0, 3) })} />
                </label>
              )}
              <button className="btn small danger" onClick={removeSelected}>Vom Feld entfernen</button>
            </section>
          )}

          {canEdit && selArrow && (
            <section className="card tb-panel">
              <h3>Ausgewählt: Pfeil</h3>
              <div className="chip-row">
                {Object.entries(ARROW_TYPES).map(([key, t]) => (
                  <button
                    key={key}
                    className={'chip' + (selArrow.type === key ? ' on' : '')}
                    onClick={() => apply((b) => ({ ...b, arrows: b.arrows.map((a) => (a.id === selArrow.id ? { ...a, type: key } : a)) }))}
                  >
                    <span className="swatch" style={{ background: t.color }} /> {t.label}
                  </button>
                ))}
              </div>
              <button className="btn small danger" onClick={removeSelected}>Pfeil löschen</button>
            </section>
          )}

          <section className="card tb-panel">
            <h3>Notiz für alle</h3>
            {canEdit ? (
              <>
                <textarea rows={4} maxLength={MAX_NOTE} value={note} placeholder="z. B. Gegner presst hoch – Doppelsechs tiefer …" onChange={(e) => live.setNote(e.target.value)} />
                <span className="muted">{note.length}/{MAX_NOTE}</span>
              </>
            ) : (
              <p className="live-note">{note || <span className="muted">Keine Notiz.</span>}</p>
            )}
          </section>

          {isTrainer && (
            <section className="card tb-panel">
              <h3>Szenario laden</h3>
              {canEdit ? (
                <>
                  <select value={load} onChange={(e) => setLoad(e.target.value)}>
                    <option value="">Vorlage oder Szenario wählen …</option>
                    <optgroup label="Vorlagen">
                      {TEMPLATES.map((t) => <option key={t.id} value={'tpl:' + t.id}>{t.name}</option>)}
                    </optgroup>
                    {scenarios.length > 0 && (
                      <optgroup label="Eigene Szenarien">
                        {scenarios.map((s) => <option key={s.id} value={'own:' + s.id}>{s.name}</option>)}
                      </optgroup>
                    )}
                  </select>
                  <button className="btn small secondary" onClick={loadStart} disabled={!load}>In die Besprechung laden</button>
                  <p className="muted">Es wird eine Kopie geladen. Das gespeicherte Szenario bleibt unverändert.</p>
                </>
              ) : (
                <p className="muted">Nur in laufenden Besprechungen möglich.</p>
              )}
            </section>
          )}

          {isTrainer && (
            <section className="card tb-panel">
              <h3>Dauerhaft speichern</h3>
              <label className="field">
                <span>Name des Szenarios</span>
                <input value={saveName} maxLength={60} onChange={(e) => setSaveName(e.target.value)} />
              </label>
              <button className="btn small" onClick={saveAsScenario} disabled={busy}>Aktuellen Stand als Szenario speichern</button>
              <p className="muted">Optional. Ohne Speichern verschwindet die Besprechung nach 3 Tagen.</p>
            </section>
          )}
        </aside>
      </div>
    </div>
  )
}
