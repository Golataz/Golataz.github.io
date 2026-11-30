import { supabase } from './supabase.js'
import { friendlyError } from './players.js'

const BUCKET = 'article-images'

// Rollen, die Artikel schreiben und veröffentlichen dürfen (muss zu can_write_articles() in der Datenbank passen).
// Das ist nur für die Oberfläche. Die echte Absicherung machen die RLS-Policies.
export const WRITER_ROLES = ['admin', 'trainer', 'reporter']
export const EDITOR_ROLES = ['admin', 'trainer'] // dürfen alle Artikel verwalten

export const MAX_EXTRA_IMAGES = 8

export const CATEGORIES = [
  { key: 'match_report', label: 'Spielbericht' },
  { key: 'news', label: 'News' },
  { key: 'announcement', label: 'Ankündigung' },
  { key: 'interview', label: 'Interview' },
  { key: 'team_story', label: 'Teamgeschichte' },
  { key: 'humor', label: 'Humor / Satire' },
  { key: 'other', label: 'Sonstiges' },
]
export const categoryLabel = (key) => CATEGORIES.find((c) => c.key === key)?.label ?? key

// ---------- Fehler ----------
function fail(error) {
  const msg = error?.message ?? ''
  if (error?.code === '23505') throw new Error('Das hast du schon gemacht.')
  if (error?.code === '23514') throw new Error('Ein Wert ist nicht erlaubt (zum Beispiel zu lang). Bitte die Eingaben prüfen.')
  if (error?.code === '42501' || /row-level security|permission denied/i.test(msg)) {
    throw new Error('Dafür fehlt dir die Berechtigung.')
  }
  throw new Error(friendlyError(error))
}

// ---------- Bilder ----------
export function imageUrl(path) {
  if (!path || !supabase) return null
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
}

// Verkleinert ein Bild im Browser: höchstens 1600 Pixel breit, Seitenverhältnis bleibt erhalten, als JPEG.
async function shrink(file, maxWidth = 1600, quality = 0.85) {
  let bitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('Dieses Bildformat wird nicht unterstützt. Bitte JPG, PNG oder WebP verwenden.')
  }
  const scale = Math.min(1, maxWidth / bitmap.width)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  if (bitmap.close) bitmap.close()
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Das Bild konnte nicht verarbeitet werden.'))), 'image/jpeg', quality)
  })
}

// Lädt ein Bild in den eigenen Ordner (<user-id>/...) hoch und gibt den Dateipfad zurück
export async function uploadArticleImage(userId, file) {
  const blob = await shrink(file)
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false })
  if (error) fail(error)
  return path
}

// Räumt Bilddateien auf. Wenn das nicht klappt, ist es nicht schlimm.
export async function removeImages(paths) {
  const list = paths.filter(Boolean)
  if (list.length === 0) return
  await supabase.storage.from(BUCKET).remove(list)
}

// ---------- Artikel ----------
const LIST_COLUMNS =
  'id, title, subtitle, excerpt, category, status, cover_path, author_id, author_name, published_at, created_at, likes:article_likes(count), comments:article_comments(count)'
const MATCH_EMBED = 'match:matches(id, played_at, opponent, is_home, competition, status, goals_for, goals_against)'

const withCounts = (a) => ({ ...a, likeCount: a.likes?.[0]?.count ?? 0, commentCount: a.comments?.[0]?.count ?? 0 })

// Alle Artikel, die der aktuelle Nutzer sehen darf (Besucher: nur veröffentlichte, Autoren auch eigene Entwürfe)
export async function listArticles() {
  const { data, error } = await supabase.from('articles').select(LIST_COLUMNS).order('created_at', { ascending: false })
  if (error) fail(error)
  return data.map(withCounts)
}

// Ein Artikel mit Spiel-Verknüpfung. Gibt null zurück, wenn es ihn nicht gibt (oder er ein fremder Entwurf ist).
export async function getArticle(id) {
  const { data, error } = await supabase
    .from('articles')
    .select(
      'id, title, subtitle, body, category, status, cover_path, images, match_id, author_id, author_name, published_at, created_at, updated_at, ' + MATCH_EMBED
    )
    .eq('id', id)
    .maybeSingle()
  if (error) {
    if (error.code === '22P02') return null // ungültige ID in der Adresse
    fail(error)
  }
  return data
}

// Legt einen Artikel an (id = null) oder ändert ihn. Gibt die ID zurück.
export async function saveArticle(id, values) {
  const row = {
    title: values.title.trim(),
    subtitle: values.subtitle.trim() || null,
    body: values.body,
    category: values.category,
    status: values.status,
    cover_path: values.cover_path || null,
    images: values.images,
    match_id: values.match_id || null,
    published_at: values.status === 'published' ? values.published_at || new Date().toISOString() : values.published_at || null,
  }
  if (id) {
    const { data, error } = await supabase.from('articles').update(row).eq('id', id).select('id')
    if (error) fail(error)
    if (!data || data.length === 0) throw new Error('Speichern nicht möglich: Dir fehlt die Berechtigung, oder der Artikel existiert nicht mehr.')
    return id
  }
  const { data, error } = await supabase.from('articles').insert(row).select('id').single()
  if (error) fail(error)
  return data.id
}

export async function deleteArticle(article) {
  const { data, error } = await supabase.from('articles').delete().eq('id', article.id).select('id')
  if (error) fail(error)
  if (!data || data.length === 0) throw new Error('Löschen nicht möglich: Dir fehlt die Berechtigung, oder der Artikel existiert nicht mehr.')
  await removeImages([article.cover_path, ...(article.images ?? [])])
}

// ---------- Likes ----------
export async function getLikes(articleId, userId) {
  const total = await supabase.from('article_likes').select('article_id', { count: 'exact', head: true }).eq('article_id', articleId)
  if (total.error) fail(total.error)
  let liked = false
  if (userId) {
    const mine = await supabase.from('article_likes').select('article_id').eq('article_id', articleId).eq('user_id', userId).maybeSingle()
    if (mine.error) fail(mine.error)
    liked = !!mine.data
  }
  return { count: total.count ?? 0, liked }
}

export async function setLike(articleId, userId, like) {
  if (like) {
    const { error } = await supabase.from('article_likes').insert({ article_id: articleId })
    // 23505 = Like gab es schon (die Datenbank erlaubt nur einen pro Nutzer und Artikel). Das ist kein Problem.
    if (error && error.code !== '23505') fail(error)
  } else {
    const { error } = await supabase.from('article_likes').delete().eq('article_id', articleId).eq('user_id', userId)
    if (error) fail(error)
  }
}

// ---------- Kommentare ----------
const COMMENT_COLUMNS = 'id, user_id, author_name, body, created_at, updated_at'

export async function listComments(articleId) {
  const { data, error } = await supabase
    .from('article_comments')
    .select(COMMENT_COLUMNS)
    .eq('article_id', articleId)
    .order('created_at', { ascending: true })
  if (error) fail(error)
  return data
}

export async function addComment(articleId, body) {
  const { data, error } = await supabase.from('article_comments').insert({ article_id: articleId, body: body.trim() }).select(COMMENT_COLUMNS).single()
  if (error) fail(error)
  return data
}

export async function updateComment(id, body) {
  const { data, error } = await supabase.from('article_comments').update({ body: body.trim() }).eq('id', id).select(COMMENT_COLUMNS)
  if (error) fail(error)
  if (!data || data.length === 0) throw new Error('Bearbeiten nicht möglich: Du darfst nur deine eigenen Kommentare ändern.')
  return data[0]
}

export async function deleteComment(id) {
  const { data, error } = await supabase.from('article_comments').delete().eq('id', id).select('id')
  if (error) fail(error)
  if (!data || data.length === 0) throw new Error('Löschen nicht möglich: Du darfst nur deine eigenen Kommentare löschen.')
}

// ---------- Darstellung ----------
export const formatDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: 'long', year: 'numeric' }) : ''
export const formatShortDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : ''
export const formatStamp = (iso) =>
  new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

// Entfernt die einfache Formatierung für Kurzvorschauen
export const plainText = (md) =>
  (md ?? '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(#{1,3}|>|[-*]|\d+\.)\s+/gm, '')
    .replace(/[*_]{1,2}([^*_]+)[*_]{1,2}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()

export const previewOf = (a, max = 140) => {
  const t = a.subtitle?.trim() || plainText(a.excerpt)
  return t.length > max ? t.slice(0, max).trimEnd() + ' …' : t
}
