import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabaseConfigured } from '../lib/supabase.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { CATEGORIES, WRITER_ROLES, listArticles } from '../lib/articles.js'
import ArticleCard from '../components/ArticleCard.jsx'

const byDate = (a, b) => new Date(b.published_at ?? b.created_at) - new Date(a.published_at ?? a.created_at)

export default function Magazine() {
  const { user, hasAnyRole } = useAuth()
  const canWrite = hasAnyRole(WRITER_ROLES)

  const [articles, setArticles] = useState([])
  const [loading, setLoading] = useState(supabaseConfigured)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')

  useEffect(() => {
    if (!supabaseConfigured) return
    let alive = true
    listArticles()
      .then((rows) => alive && setArticles(rows))
      .catch((err) => alive && setError(err.message))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [user?.id]) // nach Login/Logout neu laden, weil sich die sichtbaren Entwürfe ändern

  const match = (a) => filter === 'all' || a.category === filter
  const published = useMemo(() => articles.filter((a) => a.status === 'published' && match(a)).sort(byDate), [articles, filter]) // eslint-disable-line react-hooks/exhaustive-deps
  const drafts = useMemo(() => articles.filter((a) => a.status === 'draft' && match(a)).sort(byDate), [articles, filter]) // eslint-disable-line react-hooks/exhaustive-deps
  const [top, ...rest] = published
  const anyPublished = articles.some((a) => a.status === 'published')

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>Tägliche Tröte</h2>
          <p className="muted">Das Vereinsmagazin von Alle Lieben Tom: Spielberichte, News, Interviews und Geschichten aus dem Team.</p>
        </div>
        {canWrite && <Link to="/troete/neu" className="btn">＋ Neuer Artikel</Link>}
      </div>

      <div className="chip-row">
        <button className={'chip' + (filter === 'all' ? ' on' : '')} onClick={() => setFilter('all')}>Alle</button>
        {CATEGORIES.map((c) => (
          <button key={c.key} className={'chip' + (filter === c.key ? ' on' : '')} onClick={() => setFilter(c.key)}>{c.label}</button>
        ))}
      </div>

      {!supabaseConfigured && <p className="notice warn">Supabase ist nicht verbunden, Artikel können nicht geladen werden.</p>}
      {loading && <p className="muted">Lade Artikel …</p>}
      {error && <p className="notice error">{error}</p>}

      {!loading && !error && supabaseConfigured && published.length === 0 && (
        <div className="card empty-state">
          <div className="empty-icon" aria-hidden="true">📣</div>
          <h3>{anyPublished ? 'Keine Artikel in dieser Kategorie' : 'Noch keine Artikel'}</h3>
          <p className="muted">
            {anyPublished
              ? 'Wähle oben eine andere Kategorie oder „Alle“.'
              : 'Die erste Ausgabe der Täglichen Tröte lässt noch auf sich warten.'}
          </p>
          {canWrite && !anyPublished && <Link to="/troete/neu" className="btn">Ersten Artikel schreiben</Link>}
        </div>
      )}

      {top && (
        <div className="article-top">
          <ArticleCard article={top} featured />
        </div>
      )}
      {rest.length > 0 && (
        <>
          <h3 className="group-title">Weitere Artikel</h3>
          <div className="article-grid">
            {rest.map((a) => <ArticleCard key={a.id} article={a} />)}
          </div>
        </>
      )}

      {canWrite && drafts.length > 0 && (
        <>
          <h3 className="group-title">Entwürfe (nur für Redaktion sichtbar)</h3>
          <div className="article-grid">
            {drafts.map((a) => <ArticleCard key={a.id} article={a} />)}
          </div>
        </>
      )}
    </div>
  )
}
