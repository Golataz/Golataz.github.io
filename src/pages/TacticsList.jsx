import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabaseConfigured } from '../lib/supabase.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { CATEGORIES, categoryLabel, listScenarios } from '../lib/tactics.js'
import { TEMPLATES } from '../lib/tacticTemplates.js'
import { TacticsPreview } from '../components/TacticsPitch.jsx'

function ScenarioCard({ to, item, isTemplate }) {
  return (
    <Link to={to} className="card tactic-card plain-link">
      <div className="tactic-preview">
        <TacticsPreview data={item.data} />
      </div>
      <div className="tactic-info">
        <h3>{item.name}</h3>
        <div className="tactic-tags">
          <span className={'tag ' + (isTemplate ? 'tag-template' : 'tag-own')}>{isTemplate ? 'Vorlage' : 'Eigenes Szenario'}</span>
          <span className="tag">{categoryLabel(item.category)}</span>
        </div>
        {item.description && <p className="muted tactic-desc">{item.description}</p>}
      </div>
    </Link>
  )
}

export default function TacticsList() {
  const { hasAnyRole } = useAuth()
  const canEdit = hasAnyRole(['admin', 'trainer'])

  const [filter, setFilter] = useState('all')
  const [scenarios, setScenarios] = useState([])
  const [loading, setLoading] = useState(supabaseConfigured)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!supabaseConfigured) return
    let alive = true
    listScenarios()
      .then((rows) => alive && setScenarios(rows))
      .catch((err) => alive && setError(err.message))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [])

  const match = (item) => filter === 'all' || item.category === filter
  const templates = useMemo(() => TEMPLATES.filter(match), [filter]) // eslint-disable-line react-hooks/exhaustive-deps
  const own = useMemo(() => scenarios.filter(match), [scenarios, filter]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>Taktik</h2>
          <p className="muted">Standardsituationen und eigene Spielzüge. Vorlagen öffnen, anpassen und als eigenes Szenario speichern.</p>
        </div>
        <div className="tb-actions">
          <Link to="/live" className="btn secondary">Live-Besprechung</Link>
          {canEdit && <Link to="/taktik/neu" className="btn">＋ Neues Szenario</Link>}
        </div>
      </div>

      <div className="chip-row">
        <button className={'chip' + (filter === 'all' ? ' on' : '')} onClick={() => setFilter('all')}>Alle</button>
        {CATEGORIES.map((c) => (
          <button key={c.key} className={'chip' + (filter === c.key ? ' on' : '')} onClick={() => setFilter(c.key)}>{c.label}</button>
        ))}
      </div>

      <h2 className="group-title">Eigene Szenarien</h2>
      {!supabaseConfigured && <p className="notice warn">Supabase ist nicht verbunden, eigene Szenarien können nicht geladen werden.</p>}
      {loading && <p className="muted">Lade Szenarien …</p>}
      {error && <p className="notice error">{error}</p>}
      {!loading && !error && supabaseConfigured && own.length === 0 && (
        <p className="muted">
          {scenarios.length === 0 ? 'Noch keine eigenen Szenarien gespeichert.' : 'Keine eigenen Szenarien in dieser Kategorie.'}
          {canEdit && scenarios.length === 0 && ' Öffne eine Vorlage, passe sie an und speichere sie.'}
        </p>
      )}
      <div className="tactic-grid">
        {own.map((s) => <ScenarioCard key={s.id} to={'/taktik/szenario/' + s.id} item={s} />)}
      </div>

      <h2 className="group-title">Vorlagen</h2>
      {templates.length === 0 && <p className="muted">Keine Vorlagen in dieser Kategorie.</p>}
      <div className="tactic-grid">
        {templates.map((t) => <ScenarioCard key={t.id} to={'/taktik/vorlage/' + t.id} item={t} isTemplate />)}
      </div>
    </div>
  )
}
