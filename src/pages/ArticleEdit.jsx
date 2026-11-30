import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext.jsx'
import {
  CATEGORIES, EDITOR_ROLES, MAX_EXTRA_IMAGES, WRITER_ROLES, getArticle, imageUrl, removeImages, saveArticle, uploadArticleImage,
} from '../lib/articles.js'
import { formatDateTime, fromLocalInput, listMatches, toLocalInput, TEAM_NAME } from '../lib/matches.js'
import ArticleBody from '../components/ArticleBody.jsx'

const EMPTY = { title: '', subtitle: '', body: '', category: 'news', cover_path: '', images: [], match_id: '', published_at: '' }

export default function ArticleEdit() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, hasAnyRole } = useAuth()

  const [loading, setLoading] = useState(!!id)
  const [loadError, setLoadError] = useState('')
  const [article, setArticle] = useState(null) // gespeicherter Stand (nur beim Bearbeiten)
  const [f, setF] = useState(EMPTY)
  const [matches, setMatches] = useState([])
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')
  const [dirty, setDirty] = useState(false)

  // Bilder, die in dieser Sitzung neu hochgeladen wurden (werden bei "Abbrechen" wieder entfernt),
  // und Bilder, die beim nächsten Speichern gelöscht werden sollen
  const uploaded = useRef([])
  const toDelete = useRef([])
  const bodyRef = useRef(null)

  useEffect(() => {
    let alive = true
    listMatches().then((m) => alive && setMatches(m)).catch(() => {}) // optional: ohne Spiele geht es auch
    if (!id) return () => { alive = false }
    ;(async () => {
      try {
        const a = await getArticle(id)
        if (!alive) return
        if (!a) throw new Error('Diesen Artikel gibt es nicht.')
        const mine = a.author_id === user?.id && hasAnyRole(WRITER_ROLES)
        if (!mine && !hasAnyRole(EDITOR_ROLES)) throw new Error('Du darfst nur eigene Artikel bearbeiten.')
        setArticle(a)
        setF({
          title: a.title, subtitle: a.subtitle ?? '', body: a.body, category: a.category, cover_path: a.cover_path ?? '',
          images: a.images ?? [], match_id: a.match_id ?? '', published_at: a.published_at ? toLocalInput(a.published_at) : '',
        })
      } catch (err) {
        if (alive) setLoadError(err.message)
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => { alive = false }
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!dirty) return undefined
    const h = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])

  const set = (key) => (e) => { setF((v) => ({ ...v, [key]: e.target.value })); setDirty(true); setOk('') }
  const patch = (p) => { setF((v) => ({ ...v, ...p })); setDirty(true); setOk('') }

  // ---------- Formatierung ----------
  const edit = (fn) => {
    const el = bodyRef.current
    if (!el) return
    const s = el.selectionStart
    const e = el.selectionEnd
    const { text, from, to } = fn(f.body, s, e)
    patch({ body: text })
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(from, to) })
  }
  const wrap = (before, after, placeholder) => edit((t, s, e) => {
    const sel = t.slice(s, e) || placeholder
    return { text: t.slice(0, s) + before + sel + after + t.slice(e), from: s + before.length, to: s + before.length + sel.length }
  })
  const prefixLines = (prefix, numbered) => edit((t, s, e) => {
    const start = t.lastIndexOf('\n', s - 1) + 1
    const endIdx = t.indexOf('\n', e)
    const end = endIdx === -1 ? t.length : endIdx
    const block = t.slice(start, end) || 'Text'
    let n = 0
    const out = block.split('\n').map((l) => (numbered ? `${++n}. ` : prefix) + l).join('\n')
    return { text: t.slice(0, start) + out + t.slice(end), from: start, to: start + out.length }
  })

  // ---------- Bilder ----------
  const dropImage = (path) => {
    if (uploaded.current.includes(path)) {
      uploaded.current = uploaded.current.filter((p) => p !== path)
      removeImages([path]) // nie gespeichert, kann sofort weg
    } else {
      toDelete.current.push(path) // gespeichert: erst beim Speichern löschen
    }
  }

  const upload = async (files) => {
    setUploading(true)
    setError('')
    try {
      const list = []
      for (const file of files) list.push(await uploadArticleImage(user.id, file))
      uploaded.current.push(...list)
      return list
    } catch (err) {
      setError(err.message)
      return []
    } finally {
      setUploading(false)
    }
  }

  const pickCover = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const [path] = await upload([file])
    if (!path) return
    if (f.cover_path) dropImage(f.cover_path)
    patch({ cover_path: path })
  }

  const pickExtra = async (e) => {
    const files = Array.from(e.target.files ?? []).slice(0, MAX_EXTRA_IMAGES - f.images.length)
    e.target.value = ''
    if (files.length === 0) return
    const paths = await upload(files)
    if (paths.length) patch({ images: [...f.images, ...paths] })
  }

  // ---------- Speichern ----------
  const persist = async (status) => {
    if (!f.title.trim()) { setError('Bitte gib dem Artikel einen Titel.'); return }
    setBusy(true)
    setError('')
    setOk('')
    try {
      const savedId = await saveArticle(id ?? null, {
        ...f,
        status,
        published_at: f.published_at ? fromLocalInput(f.published_at) : null,
      })
      // Gelöschte Bilder erst jetzt entfernen, nachdem der Artikel erfolgreich gespeichert ist
      await removeImages(toDelete.current)
      toDelete.current = []
      uploaded.current = []
      setDirty(false)
      if (status === 'published') {
        navigate('/troete/' + savedId)
      } else if (!id) {
        navigate('/troete/' + savedId + '/bearbeiten', { replace: true })
      } else {
        setArticle({ ...article, status: 'draft' })
        setOk('Entwurf gespeichert.')
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const cancel = async () => {
    if (dirty && !window.confirm('Ungespeicherte Änderungen verwerfen?')) return
    await removeImages(uploaded.current)
    uploaded.current = []
    setDirty(false)
    navigate(id ? '/troete/' + id : '/troete')
  }

  const matchOptions = useMemo(
    () => matches.map((m) => ({ id: m.id, label: `${formatDateTime(m.played_at)} – ${m.is_home ? TEAM_NAME + ' vs. ' + m.opponent : m.opponent + ' vs. ' + TEAM_NAME}` })),
    [matches]
  )

  if (loading) return <p className="muted">Lade Artikel …</p>
  if (loadError) return <div><Link to="/troete" className="back-link">← Zur Tröte</Link><p className="notice error">{loadError}</p></div>

  const isPublished = article?.status === 'published'

  return (
    <div>
      <Link to={id ? '/troete/' + id : '/troete'} className="back-link" onClick={(e) => { if (dirty && !window.confirm('Ungespeicherte Änderungen gehen verloren. Trotzdem verlassen?')) e.preventDefault() }}>← Zurück</Link>
      <div className="page-head">
        <h2>{id ? 'Artikel bearbeiten' : 'Neuer Artikel'}</h2>
        {id && <span className={'tag' + (isPublished ? ' tag-own' : ' tag-warn')}>{isPublished ? 'Veröffentlicht' : 'Entwurf'}</span>}
      </div>

      {error && <p className="notice error">{error}</p>}
      {ok && <p className="notice ok">{ok}</p>}

      <form className="card form article-form" onSubmit={(e) => e.preventDefault()}>
        <label>
          Titel
          <input value={f.title} onChange={set('title')} maxLength={120} placeholder="Schlagzeile" />
        </label>
        <label>
          Untertitel / Zusammenfassung (optional)
          <input value={f.subtitle} onChange={set('subtitle')} maxLength={300} placeholder="Kurzer Teaser, erscheint in der Übersicht" />
        </label>

        <div className="form-row-2">
          <label>
            Kategorie
            <select value={f.category} onChange={set('category')}>
              {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </label>
          <label>
            Veröffentlichungsdatum
            <input type="datetime-local" value={f.published_at} onChange={set('published_at')} />
            <small className="muted">Leer lassen = Zeitpunkt der Veröffentlichung.</small>
          </label>
        </div>

        <label>
          Verknüpftes Spiel (optional)
          <select value={f.match_id} onChange={set('match_id')}>
            <option value="">Kein Spiel</option>
            {matchOptions.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
          <small className="muted">Ergebnis und Link zum Spiel erscheinen im Artikel. Das Ergebnis wird nicht doppelt gespeichert.</small>
        </label>

        <div>
          <div className="editor-bar">
            <span>Haupttext</span>
            <div className="editor-tools" role="toolbar" aria-label="Formatierung">
              <button type="button" className="chip" onClick={() => wrap('**', '**', 'fett')}><strong>B</strong></button>
              <button type="button" className="chip" onClick={() => wrap('*', '*', 'kursiv')}><em>I</em></button>
              <button type="button" className="chip" onClick={() => prefixLines('## ')}>Überschrift</button>
              <button type="button" className="chip" onClick={() => prefixLines('### ')}>Zwischentitel</button>
              <button type="button" className="chip" onClick={() => prefixLines('> ')}>Zitat</button>
              <button type="button" className="chip" onClick={() => prefixLines('- ')}>Liste</button>
              <button type="button" className="chip" onClick={() => prefixLines('', true)}>1. 2. 3.</button>
              <button type="button" className="chip" onClick={() => wrap('[', '](https://)', 'Linktext')}>Link</button>
              <button type="button" className={'chip' + (preview ? ' on' : '')} onClick={() => setPreview(!preview)}>Vorschau</button>
            </div>
          </div>
          {preview ? (
            <div className="editor-preview">{f.body.trim() ? <ArticleBody text={f.body} /> : <p className="muted">Noch kein Text.</p>}</div>
          ) : (
            <textarea ref={bodyRef} className="editor-text" rows={16} value={f.body} onChange={set('body')} maxLength={30000} placeholder="Schreibe deinen Artikel. Leerzeile = neuer Absatz." />
          )}
          <small className="muted">{f.body.length}/30000 Zeichen</small>
        </div>

        <div className="image-field">
          <strong>Titelbild (optional)</strong>
          {f.cover_path && (
            <div className="image-thumb wide">
              <img src={imageUrl(f.cover_path)} alt="Titelbild" />
              <button type="button" className="btn small danger" onClick={() => { dropImage(f.cover_path); patch({ cover_path: '' }) }}>Entfernen</button>
            </div>
          )}
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={pickCover} disabled={uploading} />
        </div>

        <div className="image-field">
          <strong>Weitere Bilder (optional, bis zu {MAX_EXTRA_IMAGES})</strong>
          {f.images.length > 0 && (
            <div className="image-thumbs">
              {f.images.map((p) => (
                <div className="image-thumb" key={p}>
                  <img src={imageUrl(p)} alt="" />
                  <button type="button" className="btn small danger" onClick={() => { dropImage(p); patch({ images: f.images.filter((x) => x !== p) }) }}>Entfernen</button>
                </div>
              ))}
            </div>
          )}
          {f.images.length < MAX_EXTRA_IMAGES && (
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={pickExtra} disabled={uploading} />
          )}
          {uploading && <span className="muted">Bild wird hochgeladen …</span>}
        </div>

        <div className="form-actions">
          {isPublished ? (
            <>
              <button type="button" className="btn" onClick={() => persist('published')} disabled={busy || uploading}>{busy ? 'Speichert …' : 'Änderungen speichern'}</button>
              <button type="button" className="btn secondary" onClick={() => persist('draft')} disabled={busy || uploading}>Zurück zum Entwurf</button>
            </>
          ) : (
            <>
              <button type="button" className="btn" onClick={() => persist('published')} disabled={busy || uploading}>{busy ? 'Speichert …' : 'Veröffentlichen'}</button>
              <button type="button" className="btn secondary" onClick={() => persist('draft')} disabled={busy || uploading}>Als Entwurf speichern</button>
            </>
          )}
          <button type="button" className="btn secondary" onClick={cancel} disabled={busy}>Abbrechen</button>
        </div>
      </form>
    </div>
  )
}
