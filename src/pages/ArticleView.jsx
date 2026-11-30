import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext.jsx'
import { EDITOR_ROLES, WRITER_ROLES, categoryLabel, deleteArticle, formatDate, getArticle, getLikes, imageUrl, saveArticle, setLike } from '../lib/articles.js'
import { OUTCOME_LABEL, matchSides, outcomeOf, formatDateTime } from '../lib/matches.js'
import ArticleBody from '../components/ArticleBody.jsx'
import ArticleComments from '../components/ArticleComments.jsx'

function MatchBox({ match }) {
  const s = matchSides(match)
  const done = match.status === 'completed'
  const outcome = done ? outcomeOf(match.goals_for, match.goals_against) : null
  return (
    <Link to={'/ergebnisse/' + match.id} className="card article-match plain-link">
      <span className="muted">Zum Spiel · {formatDateTime(match.played_at)}{match.competition ? ' · ' + match.competition : ''}</span>
      <strong className="article-match-score">
        {s.home} {done ? `${s.homeGoals} : ${s.awayGoals}` : 'vs.'} {s.away}
      </strong>
      {outcome && <span className={'outcome ' + outcome}>{OUTCOME_LABEL[outcome]}</span>}
    </Link>
  )
}

export default function ArticleView() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, hasAnyRole } = useAuth()

  const [article, setArticle] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [likes, setLikes] = useState({ count: 0, liked: false })
  const [likeBusy, setLikeBusy] = useState(false)
  const [commentCount, setCommentCount] = useState(0)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError('')
    ;(async () => {
      try {
        const a = await getArticle(id)
        if (!alive) return
        if (!a) { setArticle(null); return }
        setArticle(a)
        if (a.status === 'published') setLikes(await getLikes(a.id, user?.id))
      } catch (err) {
        if (alive) setError(err.message)
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => { alive = false }
  }, [id, user?.id])

  const toggleLike = async () => {
    if (!user) { setNotice('Zum Liken musst du dich anmelden.'); return }
    if (likeBusy) return
    setLikeBusy(true)
    setNotice('')
    const before = likes
    const like = !likes.liked
    setLikes({ count: Math.max(0, likes.count + (like ? 1 : -1)), liked: like }) // sofort anzeigen
    try {
      await setLike(article.id, user.id, like)
    } catch (err) {
      setLikes(before) // bei einem Fehler zurückrollen
      setNotice(err.message)
    } finally {
      setLikeBusy(false)
    }
  }

  const canManage = !!article && !!user && (hasAnyRole(EDITOR_ROLES) || (article.author_id === user.id && hasAnyRole(WRITER_ROLES)))

  const unpublish = async () => {
    setBusy(true)
    setNotice('')
    try {
      await saveArticle(article.id, {
        title: article.title, subtitle: article.subtitle ?? '', body: article.body, category: article.category, status: 'draft',
        cover_path: article.cover_path, images: article.images ?? [], match_id: article.match_id, published_at: article.published_at,
      })
      setArticle({ ...article, status: 'draft' })
    } catch (err) {
      setNotice(err.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!window.confirm('Artikel „' + article.title + '“ endgültig löschen? Likes und Kommentare gehen dabei verloren.')) return
    setBusy(true)
    setNotice('')
    try {
      await deleteArticle(article)
      navigate('/troete', { replace: true })
    } catch (err) {
      setNotice(err.message)
      setBusy(false)
    }
  }

  if (loading) return <p className="muted">Lade Artikel …</p>
  if (error) return <div><Link to="/troete" className="back-link">← Zur Tröte</Link><p className="notice error">{error}</p></div>
  if (!article) {
    return (
      <div>
        <Link to="/troete" className="back-link">← Zur Tröte</Link>
        <p className="card">Diesen Artikel gibt es nicht, oder er ist noch nicht veröffentlicht.</p>
      </div>
    )
  }

  const cover = imageUrl(article.cover_path)
  const published = article.status === 'published'

  return (
    <article className="article-view">
      <Link to="/troete" className="back-link">← Zur Tröte</Link>

      {!published && <p className="notice warn">Entwurf – dieser Artikel ist nur für die Redaktion sichtbar.</p>}
      {notice && <p className="notice error">{notice}</p>}

      <header className="article-head">
        <span className="tag">{categoryLabel(article.category)}</span>
        <h1>{article.title}</h1>
        {article.subtitle && <p className="article-subtitle">{article.subtitle}</p>}
        <p className="muted">
          Von {article.author_name} · {formatDate(article.published_at ?? article.created_at)}
        </p>
      </header>

      {cover && <img className="article-hero" src={cover} alt="" />}

      {article.match && <MatchBox match={article.match} />}

      <ArticleBody text={article.body} />

      {article.images?.length > 0 && (
        <div className="article-gallery">
          {article.images.map((p) => (
            <a key={p} href={imageUrl(p)} target="_blank" rel="noopener noreferrer">
              <img src={imageUrl(p)} alt="" loading="lazy" />
            </a>
          ))}
        </div>
      )}

      {canManage && (
        <div className="article-admin">
          <Link to={'/troete/' + article.id + '/bearbeiten'} className="btn small secondary">Bearbeiten</Link>
          {published && <button className="btn small secondary" onClick={unpublish} disabled={busy}>Zurück zum Entwurf</button>}
          <button className="btn small danger" onClick={remove} disabled={busy}>Löschen</button>
        </div>
      )}

      {published && (
        <>
          <div className="like-bar">
            <button
              className={'like-btn' + (likes.liked ? ' liked' : '')}
              onClick={toggleLike}
              disabled={likeBusy}
              aria-pressed={likes.liked}
              title={user ? (likes.liked ? 'Like entfernen' : 'Gefällt mir') : 'Zum Liken anmelden'}
            >
              <span className="heart" aria-hidden="true">{likes.liked ? '♥' : '♡'}</span>
              {likes.liked ? 'Gefällt dir' : 'Gefällt mir'}
            </button>
            <span className="muted">{likes.count} {likes.count === 1 ? 'Like' : 'Likes'} · {commentCount} {commentCount === 1 ? 'Kommentar' : 'Kommentare'}</span>
            {!user && <span className="muted"><Link to="/login">Anmelden</Link>, um zu liken.</span>}
          </div>
          <ArticleComments articleId={article.id} onCount={setCommentCount} />
        </>
      )}
    </article>
  )
}
