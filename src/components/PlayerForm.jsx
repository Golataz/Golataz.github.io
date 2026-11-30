import { useEffect, useState } from 'react'
import { POSITIONS } from '../lib/positions.js'
import { photoUrl } from '../lib/players.js'

const MAX_UPLOAD_MB = 10

// Formular im Fenster zum Anlegen (player = null) oder Bearbeiten eines Spielers.
export default function PlayerForm({ player, onSave, onCancel }) {
  const [name, setName] = useState(player?.name ?? '')
  const [position, setPosition] = useState(player?.player_position ?? 'ST')
  const [number, setNumber] = useState(player ? String(player.jersey_number) : '')
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [removePhoto, setRemovePhoto] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // Vorschau für ein neu gewähltes Bild
  useEffect(() => {
    if (!file) {
      setPreview(null)
      return
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  // Mit der Escape-Taste schließen
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onCancel])

  function pickFile(e) {
    const f = e.target.files?.[0]
    setError('')
    if (!f) return
    if (!f.type.startsWith('image/')) {
      setError('Bitte ein Bild auswählen (JPG, PNG oder WebP).')
      e.target.value = ''
      return
    }
    if (f.size > MAX_UPLOAD_MB * 1024 * 1024) {
      setError(`Das Bild ist größer als ${MAX_UPLOAD_MB} MB.`)
      e.target.value = ''
      return
    }
    setFile(f)
    setRemovePhoto(false)
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')

    const trimmed = name.trim()
    if (trimmed.length < 1 || trimmed.length > 40) {
      setError('Der Name muss 1 bis 40 Zeichen lang sein.')
      return
    }
    if (!/^\d{1,2}$/.test(number.trim())) {
      setError('Die Rückennummer muss eine Zahl von 0 bis 99 sein.')
      return
    }

    setBusy(true)
    try {
      await onSave({
        name: trimmed,
        player_position: position,
        jersey_number: Number(number.trim()),
        file,
        removePhoto,
      })
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  const currentUrl = removePhoto ? null : photoUrl(player?.photo_path)
  const shown = preview ?? currentUrl

  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="player-form-title">
        <h2 id="player-form-title">{player ? 'Spieler bearbeiten' : 'Spieler hinzufügen'}</h2>

        <form onSubmit={handleSubmit} className="form">
          <label>
            Spielername
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required autoFocus />
          </label>

          <div className="form-row">
            <label>
              Position
              <select value={position} onChange={(e) => setPosition(e.target.value)}>
                {POSITIONS.map((p) => (
                  <option key={p.key} value={p.key}>{p.key} – {p.label}</option>
                ))}
              </select>
            </label>
            <label>
              Rückennummer
              <input
                value={number}
                onChange={(e) => setNumber(e.target.value)}
                inputMode="numeric"
                maxLength={2}
                placeholder="0–99"
                required
              />
            </label>
          </div>

          <div className="photo-field">
            <div className="avatar">
              {shown ? <img src={shown} alt="Vorschau" /> : <span aria-hidden="true">?</span>}
            </div>
            <div className="photo-controls">
              <label>
                Profilbild (optional)
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={pickFile} />
              </label>
              {player?.photo_path && !file && (
                <label className="check">
                  <input type="checkbox" checked={removePhoto} onChange={(e) => setRemovePhoto(e.target.checked)} />
                  Bild entfernen
                </label>
              )}
              <p className="muted">Das Bild wird automatisch quadratisch zugeschnitten und verkleinert.</p>
            </div>
          </div>

          {error && <p className="notice error">{error}</p>}

          <div className="form-actions">
            <button type="button" className="btn secondary" onClick={onCancel} disabled={busy}>Abbrechen</button>
            <button className="btn" disabled={busy}>{busy ? 'Speichere …' : 'Speichern'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}
