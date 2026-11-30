import { Fragment } from 'react'

// Zeigt den Artikeltext an. Unterstützt eine einfache Formatierung (Markdown-Stil):
//   ## Überschrift   ### Zwischenüberschrift   **fett**   *kursiv*   [Text](https://adresse)
//   > Zitat           - Liste                    1. Nummerierte Liste   Leerzeile = neuer Absatz
// Es wird bewusst kein HTML aus dem Text übernommen. Alles wird als React-Element gebaut,
// dadurch kann niemand Schadcode in einen Artikel einschleusen.

const INLINE = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g

function inline(text) {
  return text.split(INLINE).map((part, i) => {
    if (!part) return null
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={i}>{part.slice(2, -2)}</strong>
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={i}>{part.slice(1, -1)}</em>
    const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/)
    if (link) {
      return (
        <a key={i} href={link[2]} target="_blank" rel="noopener noreferrer nofollow">
          {link[1]}
        </a>
      )
    }
    return <Fragment key={i}>{part}</Fragment>
  })
}

// Zerlegt den Text in Blöcke
function parse(text) {
  const lines = (text ?? '').replace(/\r\n/g, '\n').split('\n')
  const blocks = []
  let para = []
  let list = null

  const flushPara = () => {
    if (para.length) blocks.push({ type: 'p', text: para.join(' ') })
    para = []
  }
  const flushList = () => {
    if (list) blocks.push(list)
    list = null
  }

  for (const raw of lines) {
    const line = raw.trimEnd()
    if (!line.trim()) { flushPara(); flushList(); continue }

    let m
    if ((m = line.match(/^(#{2,3})\s+(.+)$/))) {
      flushPara(); flushList()
      blocks.push({ type: m[1].length === 2 ? 'h2' : 'h3', text: m[2] })
    } else if ((m = line.match(/^>\s?(.*)$/))) {
      flushPara(); flushList()
      const last = blocks[blocks.length - 1]
      if (last?.type === 'quote') last.text += ' ' + m[1]
      else blocks.push({ type: 'quote', text: m[1] })
    } else if ((m = line.match(/^[-*]\s+(.+)$/))) {
      flushPara()
      if (list?.type !== 'ul') { flushList(); list = { type: 'ul', items: [] } }
      list.items.push(m[1])
    } else if ((m = line.match(/^\d+\.\s+(.+)$/))) {
      flushPara()
      if (list?.type !== 'ol') { flushList(); list = { type: 'ol', items: [] } }
      list.items.push(m[1])
    } else {
      flushList()
      para.push(line.trim())
    }
  }
  flushPara(); flushList()
  return blocks
}

export default function ArticleBody({ text }) {
  const blocks = parse(text)
  return (
    <div className="article-body">
      {blocks.map((b, i) => {
        if (b.type === 'h2') return <h2 key={i}>{inline(b.text)}</h2>
        if (b.type === 'h3') return <h3 key={i}>{inline(b.text)}</h3>
        if (b.type === 'quote') return <blockquote key={i}>{inline(b.text)}</blockquote>
        if (b.type === 'ul') return <ul key={i}>{b.items.map((t, j) => <li key={j}>{inline(t)}</li>)}</ul>
        if (b.type === 'ol') return <ol key={i}>{b.items.map((t, j) => <li key={j}>{inline(t)}</li>)}</ol>
        return <p key={i}>{inline(b.text)}</p>
      })}
    </div>
  )
}
