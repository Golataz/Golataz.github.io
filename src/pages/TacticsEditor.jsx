import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabaseConfigured } from '../lib/supabase.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { listPlayers } from '../lib/players.js'
import { loadLineup } from '../lib/lineup.js'
import { FORMATIONS } from '../lib/formations.js'
import {
  ARROW_TYPES, CATEGORIES, MAX_ARROWS, MAX_MARKERS, deleteScenario, emptyData, getScenario, saveScenario, serializeData, uid,
} from '../lib/tactics.js'
import { getTemplate } from '../lib/tacticTemplates.js'
import { TacticsBoard } from '../components/TacticsPitch.jsx'

const sig = (d) => JSON.stringify(serializeData(d))
const initials = (name) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('').slice(0, 3)

export default function TacticsEditor() {
  const { id, tplId } = useParams()
  const navigate = useNavigate()
  const { hasAnyRole } = useAuth()
  // Nur Admin und Trainer sehen Bedienelemente. Die echte Absicherung machen die RLS-Policies in Supabase.
  const canEdit = hasAnyRole(['admin', 'trainer'])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [squad, setSquad] = useState([])
  const [base, setBase] = useState(null) // Ausgangsstand: { scenarioId, isTemplate, meta, data, sig }
  const [data, setData] = useState(emptyData())
  const [meta, setMeta] = useState({ name: '', category: 'custom', description: '' })
  const [history, setHistory] = useState([])
  const [mode, setMode] = useState('select')
  const [selected, setSelected] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [ok, setOk] = useState('')
  const [pick, setPick] = useState('')

  const dataRef = useRef(data)
  dataRef.current = data

  // ---------- Laden ----------
  useEffect(() => {
    let alive = true
    setLoading(true)
    setError('')
    ;(async () => {
      try {
        let start
        if (tplId) {
          const t = getTemplate(tplId)
          if (!t) throw new Error('Diese Vorlage gibt es nicht.')
          start = { scenarioId: null, isTemplate: true, name: t.name + ' – angepasst', category: t.category, description: t.description, data: t.data, title: t.name }
        } else if (id) {
          if (!supabaseConfigured) throw new Error('Supabase ist nicht verbunden.')
          const s = await getScenario(id)
          if (!s) throw new Error('Dieses Szenario gibt es nicht (mehr).')
          start = { scenarioId: s.id, isTemplate: false, name: s.name, category: s.category, description: s.description ?? '', data: s.data, title: s.name }
        } else {
          start = { scenarioId: null, isTemplate: false, name: '', category: 'custom', description: '', data: emptyData('full'), title: 'Neues Szenario' }
        }
        // Kader laden (für die Spieler-Marker). Ohne Kader funktionieren Platzhalter trotzdem.
        let players = []
        if (supabaseConfigured) {
          try { players = await listPlayers() } catch { setNotice('Der Kader konnte nicht geladen werden. Du kannst trotzdem mit Platzhaltern arbeiten.') }
        }
        if (!alive) return
        setSquad(players)
        const m = { name: start.name, category: start.category, description: start.description }
        setBase({ scenarioId: start.scenarioId, isTemplate: start.isTemplate, title: start.title, meta: m, data: start.data, sig: sig(start.data) })
        setMeta(m)
        setData(start.data)
        setHistory([])
        setSelected(null)
        setMode('select')
      } catch (err) {
        if (alive) setError(err.message)
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => { alive = false }
  }, [id, tplId])

  const dirty = useMemo(() => {
    if (!base) return false
    return sig(data) !== base.sig || meta.name !== base.meta.name || meta.category !== base.meta.category || meta.description !== base.meta.description
  }, [data, meta, base])

  // Warnung beim Schließen/Neuladen des Tabs mit ungespeicherten Änderungen
  useEffect(() => {
    if (!dirty || !canEdit) return undefined
    const handler = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty, canEdit])

  // ---------- Änderungen am Szenario ----------
  const pushHistory = useCallback(() => setHistory((h) => [...h.slice(-49), dataRef.current]), [])
  const apply = useCallback((fn) => {
    pushHistory()
    setData((d) => fn(d))
    setOk('')
  }, [pushHistory])

  const undo = () => {
    setHistory((h) => {
      if (h.length === 0) return h
      setData(h[h.length - 1])
      setSelected(null)
      return h.slice(0, -1)
    })
  }

  const removeSelected = useCallback(() => {
    if (!selected) return
    apply((d) => selected.kind === 'marker'
      ? { ...d, players: d.players.filter((p) => p.id !== selected.id) }
      : { ...d, arrows: d.arrows.filter((a) => a.id !== selected.id) })
    setSelected(null)
  }, [selected, apply])

  // Entf-Taste löscht die Auswahl (nicht, solange man in einem Eingabefeld schreibt)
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
  }, [canEdit, selected, removeSelected])

  const defaultY = data.view === 'attack' ? 0.3 : 0.6
  const spot = () => {
    const n = data.players.length
    return { x: Math.min(0.9, 0.2 + (n % 8) * 0.09), y: defaultY + (Math.floor(n / 8) % 3) * 0.05 }
  }
  const room = () => {
    if (data.players.length >= MAX_MARKERS) {
      setNotice('Es sind höchstens ' + MAX_MARKERS + ' Spieler und Marker pro Szenario möglich.')
      return false
    }
    return true
  }

  const addSquadPlayer = (playerId) => {
    setPick('')
    const p = squad.find((s) => s.id === playerId)
    if (!p || !room()) return
    const m = { id: uid(), kind: 'own', playerId: p.id, label: initials(p.name), ...spot() }
    apply((d) => ({ ...d, players: [...d.players, m] }))
    setSelected({ kind: 'marker', id: m.id })
  }
  const addMarker = (kind) => {
    if (!room()) return
    if (kind === 'ball' && data.players.some((p) => p.kind === 'ball')) {
      setNotice('Es gibt schon einen Ball auf dem Feld.')
      return
    }
    const label = kind === 'opp' ? 'G' : kind === 'own' ? String(data.players.filter((p) => p.kind === 'own').length + 1) : ''
    const m = { id: uid(), kind, playerId: null, label, ...spot() }
    apply((d) => ({ ...d, players: [...d.players, m] }))
    setSelected({ kind: 'marker', id: m.id })
  }

  const takeLineup = async () => {
    if (!supabaseConfigured) return
    if (data.players.some((p) => p.kind === 'own') && !window.confirm('Alle eigenen Spieler auf dem Feld werden durch die gespeicherte Startelf ersetzt. Fortfahren?')) return
    setBusy(true)
    setNotice('')
    try {
      const lineup = await loadLineup()
      const slots = FORMATIONS[lineup.formation]
      if (!slots) throw new Error('Unbekannte Formation in der gespeicherten Aufstellung.')
      const added = lineup.entries
        .map((e) => {
          const p = squad.find((s) => s.id === e.player_id)
          const slot = slots[e.slot]
          if (!p || !slot) return null
          return { id: uid(), kind: 'own', playerId: p.id, label: initials(p.name), x: slot.x / 100, y: 0.03 + (slot.y / 100) * 0.94 }
        })
        .filter(Boolean)
      if (added.length === 0) throw new Error('Es ist noch keine Startelf gespeichert.')
      apply((d) => {
        const rest = d.players.filter((p) => p.kind !== 'own')
        return { ...d, view: 'full', players: [...rest, ...added].slice(0, MAX_MARKERS) }
      })
      setSelected(null)
    } catch (err) {
      setNotice(err.message)
    } finally {
      setBusy(false)
    }
  }

  const reset = () => {
    if (!base) return
    if (dirty && !window.confirm('Alle ungespeicherten Änderungen verwerfen und zum Ausgangsstand zurückkehren?')) return
    setData(base.data)
    setMeta(base.meta)
    setHistory([])
    setSelected(null)
    setOk('')
    setNotice('')
  }

  const clearArrows = () => {
    if (data.arrows.length === 0) return
    if (!window.confirm('Alle Pfeile von diesem Board entfernen?')) return
    apply((d) => ({ ...d, arrows: [] }))
    setSelected(null)
  }

  const setView = (view) => apply((d) => ({ ...d, view }))

  // ---------- Speichern ----------
  const persist = async (scenarioId) => {
    const name = meta.name.trim()
    if (!name) { setNotice('Bitte gib dem Szenario einen Namen.'); return }
    if (name.length > 60) { setNotice('Der Name darf höchstens 60 Zeichen lang sein.'); return }
    setBusy(true)
    setNotice('')
    setOk('')
    try {
      const savedId = await saveScenario(scenarioId, { name, category: meta.category, description: meta.description, data })
      const m = { name, category: meta.category, description: meta.description.trim() }
      setMeta(m)
      if (scenarioId && scenarioId === base.scenarioId) {
        setBase({ ...base, meta: m, data, sig: sig(data) })
        setOk('Gespeichert.')
      } else {
        // neues Szenario angelegt: auf dessen Seite wechseln
        setBase({ scenarioId: savedId, isTemplate: false, title: name, meta: m, data, sig: sig(data) })
        navigate('/taktik/szenario/' + savedId, { replace: true })
      }
    } catch (err) {
      setNotice(err.message)
    } finally {
      setBusy(false)
    }
  }

  const saveCopy = () => {
    if (meta.name.trim() && meta.name.trim() === base?.meta.name) setMeta({ ...meta, name: meta.name.trim() + ' (Kopie)' })
    persist(null)
  }

  const remove = async () => {
    if (!base?.scenarioId) return
    if (!window.confirm('Szenario „' + base.meta.name + '“ endgültig löschen?')) return
    setBusy(true)
    setNotice('')
    try {
      await deleteScenario(base.scenarioId)
      navigate('/taktik', { replace: true })
    } catch (err) {
      setNotice(err.message)
      setBusy(false)
    }
  }

  const leave = (e) => {
    if (dirty && canEdit && !window.confirm('Es gibt ungespeicherte Änderungen. Seite wirklich verlassen?')) e.preventDefault()
  }

  // ---------- Anzeige ----------
  if (loading) return <p className="muted">Lade Taktikboard …</p>
  if (error) {
    return (
      <div>
        <Link to="/taktik" className="back-link">← Zurück zur Übersicht</Link>
        <p className="notice error">{error}</p>
      </div>
    )
  }

  const onBoard = new Set(data.players.map((p) => p.playerId).filter(Boolean))
  const free = squad.filter((p) => !onBoard.has(p.id)).sort((a, b) => a.jersey_number - b.jersey_number)
  const selMarker = selected?.kind === 'marker' ? data.players.find((p) => p.id === selected.id) : null
  const selArrow = selected?.kind === 'arrow' ? data.arrows.find((a) => a.id === selected.id) : null
  const isTemplate = base.isTemplate
  const isSaved = !!base.scenarioId

  const updateMarker = (patch) => apply((d) => ({ ...d, players: d.players.map((p) => (p.id === selMarker.id ? { ...p, ...patch } : p)) }))
  const assign = (playerId) => {
    if (!playerId) return updateMarker({ playerId: null })
    const p = squad.find((s) => s.id === playerId)
    updateMarker({ playerId, label: p ? initials(p.name) : selMarker.label })
  }

  const modeHint = mode === 'select'
    ? 'Spieler ziehen, um sie zu verschieben. Spieler oder Pfeil antippen, um sie auszuwählen.'
    : 'Auf dem Feld von Start nach Ende ziehen. Die Enden rasten an Spielern ein. Zum Verschieben wieder auf „Bewegen“ wechseln.'

  return (
    <div>
      <Link to="/taktik" className="back-link" onClick={leave}>← Zurück zur Übersicht</Link>
      <div className="page-head">
        <div>
          <h2>{isSaved ? base.meta.name : isTemplate ? base.title : 'Neues Szenario'}</h2>
          <p className="muted">
            {isTemplate && 'Vorlage – wird nie überschrieben. Änderungen speicherst du als eigenes Szenario.'}
            {isSaved && 'Eigenes Szenario'}
            {!isSaved && !isTemplate && 'Leeres Board. Füge Spieler hinzu und zeichne Laufwege.'}
          </p>
        </div>
        {dirty && canEdit && <span className="tag tag-warn">Ungespeichert</span>}
      </div>

      {!canEdit && <p className="notice">Du kannst dieses Szenario ansehen. Bearbeiten und Speichern dürfen nur Trainer und Admins.</p>}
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
              data={data}
              players={squad}
              editable={canEdit}
              mode={mode}
              selected={selected}
              onChange={setData}
              onBegin={pushHistory}
              onSelect={setSelected}
              onNotice={setNotice}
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
              <button className="btn small secondary" onClick={undo} disabled={history.length === 0}>↶ Rückgängig</button>
              <button className="btn small secondary" onClick={removeSelected} disabled={!selected}>Auswahl löschen</button>
              <button className="btn small secondary" onClick={clearArrows} disabled={data.arrows.length === 0}>Alle Pfeile löschen</button>
              <button className="btn small secondary" onClick={reset} disabled={!dirty}>Zurücksetzen</button>
              <button className="btn small secondary" onClick={() => setView(data.view === 'full' ? 'attack' : 'full')}>
                {data.view === 'full' ? 'Nur Angriffshälfte' : 'Ganzes Feld'}
              </button>
            </div>
          )}
        </div>

        <aside className="tb-side">
          {canEdit && (
            <section className="card tb-panel">
              <h3>Spieler hinzufügen</h3>
              <select value={pick} onChange={(e) => addSquadPlayer(e.target.value)} disabled={free.length === 0}>
                <option value="">{free.length === 0 ? 'Alle Kaderspieler sind auf dem Feld' : 'Kaderspieler wählen …'}</option>
                {free.map((p) => <option key={p.id} value={p.id}>{p.jersey_number} · {p.name} ({p.player_position})</option>)}
              </select>
              <div className="tb-actions">
                <button className="btn small secondary" onClick={() => addMarker('own')}>＋ Platzhalter</button>
                <button className="btn small secondary" onClick={() => addMarker('opp')}>＋ Gegner</button>
                <button className="btn small secondary" onClick={() => addMarker('ball')}>＋ Ball</button>
              </div>
              <button className="btn small secondary" onClick={takeLineup} disabled={busy || !supabaseConfigured}>Aufstellung übernehmen</button>
              <p className="muted">{data.players.length}/{MAX_MARKERS} Marker · {data.arrows.length}/{MAX_ARROWS} Pfeile</p>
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
                    onClick={() => apply((d) => ({ ...d, arrows: d.arrows.map((a) => (a.id === selArrow.id ? { ...a, type: key } : a)) }))}
                  >
                    <span className="swatch" style={{ background: t.color }} /> {t.label}
                  </button>
                ))}
              </div>
              <button className="btn small danger" onClick={removeSelected}>Pfeil löschen</button>
            </section>
          )}

          <section className="card tb-panel">
            <h3>{canEdit ? 'Szenario' : 'Beschreibung'}</h3>
            {canEdit ? (
              <>
                <label className="field">
                  <span>Name</span>
                  <input value={meta.name} maxLength={60} placeholder="z. B. Eckenszenario 1" onChange={(e) => setMeta({ ...meta, name: e.target.value })} />
                </label>
                <label className="field">
                  <span>Kategorie</span>
                  <select value={meta.category} onChange={(e) => setMeta({ ...meta, category: e.target.value })}>
                    {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                  </select>
                </label>
                <label className="field">
                  <span>Beschreibung (optional)</span>
                  <textarea rows={3} maxLength={1000} value={meta.description} onChange={(e) => setMeta({ ...meta, description: e.target.value })} />
                </label>
                <div className="tb-actions">
                  {isSaved ? (
                    <>
                      <button className="btn" onClick={() => persist(base.scenarioId)} disabled={busy || !dirty}>{busy ? 'Speichert …' : 'Speichern'}</button>
                      <button className="btn secondary" onClick={saveCopy} disabled={busy}>Als Kopie speichern</button>
                      <button className="btn danger" onClick={remove} disabled={busy}>Löschen</button>
                    </>
                  ) : (
                    <button className="btn" onClick={() => persist(null)} disabled={busy || !supabaseConfigured}>{busy ? 'Speichert …' : 'Als Szenario speichern'}</button>
                  )}
                </div>
              </>
            ) : (
              <p className="muted">{meta.description || 'Keine Beschreibung.'}</p>
            )}
          </section>
        </aside>
      </div>
    </div>
  )
}
