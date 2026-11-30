import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext.jsx'
import { addComment, deleteComment, formatStamp, listComments, updateComment } from '../lib/articles.js'

function CommentItem({ c, canEdit, canDelete, onChanged, onRemoved, onError }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(c.body)
  const [busy, setBusy] = useState(false)

  const save = async () => {
    if (!text.trim()) return
    setBusy(true)
    try {
      onChanged(await updateComment(c.id, text))
      setEditing(false)
    } catch (err) {
      onError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!window.confirm('Kommentar wirklich löschen?')) return
    setBusy(true)
    try {
      await deleteComment(c.id)
      onRemoved(c.id)
    } catch (err) {
      onError(err.message)
      setBusy(false)
    }
  }

  const edited = new Date(c.updated_at) - new Date(c.created_at) > 1000

  return (
    <li className="comment">
      <div className="comment-head">
        <strong>{c.author_name}</strong>
        <span className="muted">{formatStamp(c.created_at)}{edited && ' · bearbeitet'}</span>
      </div>
      {editing ? (
        <>
          <textarea rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="comment-actions">
            <button className="btn small" onClick={save} disabled={busy || !text.trim()}>{busy ? 'Speichert …' : 'Speichern'}</button>
            <button className="btn small secondary" onClick={() => { setEditing(false); setText(c.body) }} disabled={busy}>Abbrechen</button>
          </div>
        </>
      ) : (
        <>
          <p className="comment-body">{c.body}</p>
          {(canEdit || canDelete) && (
            <div className="comment-actions">
              {canEdit && <button className="btn small secondary" onClick={() => setEditing(true)}>Bearbeiten</button>}
              {canDelete && <button className="btn small danger" onClick={remove} disabled={busy}>{canEdit ? 'Löschen' : 'Löschen (Moderation)'}</button>}
            </div>
          )}
        </>
      )}
    </li>
  )
}

export default function ArticleComments({ articleId, onCount }) {
  const { user, hasRole } = useAuth()
  const [comments, setComments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    listComments(articleId)
      .then((rows) => { if (alive) { setComments(rows); onCount?.(rows.length) } })
      .catch((err) => alive && setError(err.message))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [articleId]) // eslint-disable-line react-hooks/exhaustive-deps

  const update = (next) => { setComments(next); onCount?.(next.length) }

  const submit = async (e) => {
    e.preventDefault()
    if (!text.trim()) return
    setBusy(true)
    setError('')
    try {
      const c = await addComment(articleId, text)
      update([...comments, c])
      setText('')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const isAdmin = hasRole('admin')

  return (
    <section className="comments" aria-label="Kommentare">
      <h3>Kommentare ({comments.length})</h3>
      {error && <p className="notice error">{error}</p>}
      {loading && <p className="muted">Lade Kommentare …</p>}
      {!loading && comments.length === 0 && <p className="muted">Noch keine Kommentare. Sei der Erste!</p>}

      <ul className="comment-list">
        {comments.map((c) => {
          const own = user?.id === c.user_id
          return (
            <CommentItem
              key={c.id}
              c={c}
              canEdit={own}
              canDelete={own || isAdmin}
              onChanged={(n) => update(comments.map((x) => (x.id === n.id ? n : x)))}
              onRemoved={(id) => update(comments.filter((x) => x.id !== id))}
              onError={setError}
            />
          )
        })}
      </ul>

      {user ? (
        <form className="comment-form" onSubmit={submit}>
          <textarea rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Schreibe einen Kommentar …" />
          <div className="comment-actions">
            <button className="btn" disabled={busy || !text.trim()}>{busy ? 'Sendet …' : 'Kommentieren'}</button>
            <span className="muted">{text.length}/2000</span>
          </div>
        </form>
      ) : (
        <p className="notice">
          <Link to="/login">Melde dich an</Link>, um zu kommentieren.
        </p>
      )}
    </section>
  )
}
