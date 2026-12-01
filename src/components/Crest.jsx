import { useState } from 'react'
import Logo from './Logo.jsx'
import { crestUrl, useCrests } from '../lib/crests.js'

// Kleines Vereinswappen. Ohne Kennung oder wenn das Bild nicht lädt, wird nichts angezeigt.
export default function Crest({ id, size = 24 }) {
  const [failed, setFailed] = useState(false)
  const url = crestUrl(id)
  if (!url || failed) return null
  return <img className="crest" src={url} width={size} height={size} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
}

// Logo unseres Clubs: das EA-Wappen, sonst das Platzhalter-Logo
export function OwnLogo({ size = 44 }) {
  const { own } = useCrests()
  const [failed, setFailed] = useState(false)
  const url = crestUrl(own)
  if (!url || failed) return <Logo size={size} />
  return <img className="crest own-crest" src={url} width={size} height={size} alt="Wappen Alle Lieben Tom" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
}
