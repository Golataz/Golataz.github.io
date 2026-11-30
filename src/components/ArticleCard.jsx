import { Link } from 'react-router-dom'
import { categoryLabel, formatShortDate, imageUrl, previewOf } from '../lib/articles.js'

// Karte für die Magazinübersicht. featured = großer Aufmacher für den neuesten Artikel.
export default function ArticleCard({ article: a, featured }) {
  const cover = imageUrl(a.cover_path)
  const date = a.published_at ?? a.created_at
  return (
    <Link to={'/troete/' + a.id} className={'card article-card plain-link' + (featured ? ' featured' : '')}>
      <div className={'article-cover' + (cover ? '' : ' empty')}>
        {cover ? <img src={cover} alt="" loading={featured ? 'eager' : 'lazy'} /> : <span aria-hidden="true">📣</span>}
        <span className="tag article-cat">{categoryLabel(a.category)}</span>
        {a.status === 'draft' && <span className="tag tag-warn article-draft">Entwurf</span>}
      </div>
      <div className="article-card-body">
        <h3>{a.title}</h3>
        <p className="muted article-preview">{previewOf(a, featured ? 220 : 130)}</p>
        <div className="article-meta">
          <span>{a.author_name} · {formatShortDate(date)}</span>
          <span className="article-counts">
            <span title="Likes">♥ {a.likeCount}</span>
            <span title="Kommentare">💬 {a.commentCount}</span>
          </span>
        </div>
      </div>
    </Link>
  )
}
