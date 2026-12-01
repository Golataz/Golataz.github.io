import { useCallback, useEffect, useState } from 'react'
import { MATCH_TYPES, PLATFORMS, forgetDeletedEaMatches, formatSyncTime, importEaItems, listEaMatches, loadEaSettings, matchTypeLabel, resolveEaMatch, runEaSync, saveEaSettings } from '../lib/ea.js'
import { listMatches, formatDateTime } from '../lib/matches.js'
import { parseEaMatches } from '../lib/eaParse.js'
import SyncStatus from './SyncStatus.jsx'
import Crest from './Crest.jsx'

function summary(r) {
  const parts = []
  if (r.imported) parts.push(`${r.imported} neu importiert`)
  if (r.linked) parts.push(`${r.linked} mit vorhandenem Spiel verknüpft`)
  if (r.review) parts.push(`${r.review} zur Prüfung`)
  if (r.skipped) parts.push(`${r.skipped} schon bekannt`)
  return parts.length ? parts.join(', ') : 'keine neuen Spiele'
}

export default function EaSyncPanel({ onChanged }) {
  const [s, setS] = useState(undefined) // undefined = lädt, null = Migration fehlt
  const [form, setForm] = useState(null)
  const [eaMatches, setEaMatches] = useState([])
  const [ownMatches, setOwnMatches] = useState([])
  const [linkChoice, setLinkChoice] = useState({})
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const [testOut, setTestOut] = useState(null)
  const [pasteType, setPasteType] = useState('leagueMatch')
  const [pasteText, setPasteText] = useState('')
  const [tick, setTick] = useState(0)

  const load = useCallback(async () => {
    try {
      const row = await loadEaSettings()
      setS(row)
      if (row) setForm({ club_id: row.club_id ?? '', platform: row.platform, match_types: row.match_types, enabled: row.enabled, own_crest: row.own_crest ?? '' })
      setEaMatches(await listEaMatches())
      setOwnMatches(await listMatches())
    } catch (err) {
      setError(err.message)
    }
    setTick((t) => t + 1)
  }, [])
  useEffect(() => { load() }, [load])

  const after = async () => { await load(); await onChanged?.() }

  const run = async (name, fn) => {
    setBusy(name)
    setError('')
    setMsg('')
    try {
      await fn()
    } catch (err) {
      setError(err.message)
      await load()
    } finally {
      setBusy('')
    }
  }

  const save = (e) => {
    e.preventDefault()
    run('save', async () => {
      const id = form.club_id.trim()
      if (id && !/^\d{1,20}$/.test(id)) throw new Error('Die Club-ID besteht nur aus Ziffern.')
      if (form.match_types.length === 0) throw new Error('Bitte mindestens eine Spielart wählen.')
      if (form.enabled && !id) throw new Error('Zum Einschalten wird eine Club-ID benötigt.')
      const crest = form.own_crest.trim()
      if (crest && !/^\d{1,12}$/.test(crest)) throw new Error('Die Wappen-Kennung besteht nur aus Ziffern.')
      await saveEaSettings({ club_id: id || null, platform: form.platform, match_types: form.match_types, enabled: form.enabled, own_crest: crest || null })
      setMsg('Einstellungen gespeichert.')
      await load()
    })
  }

  const toggleType = (key) =>
    setForm((f) => ({ ...f, match_types: f.match_types.includes(key) ? f.match_types.filter((k) => k !== key) : [...f.match_types, key] }))

  const sync = () => run('sync', async () => {
    const r = await runEaSync('sync')
    if (r.skipped) setMsg(r.skipped)
    else setMsg('Synchronisation erfolgreich: ' + summary(r) + (r.unreadable ? `. ${r.unreadable} Spiel(e) von EA waren nicht lesbar und wurden übersprungen.` : '.'))
    await after()
  })

  const test = () => run('test', async () => {
    setTestOut(await runEaSync('test'))
  })

  const importPasted = () => run('paste', async () => {
    const { items, unreadable, total } = parseEaMatches(pasteText, form.club_id.trim(), pasteType)
    if (items.length === 0) throw new Error('Die Liste ist leer: Es gibt keine Spiele zu importieren.')
    const r = await importEaItems(items)
    setMsg(`Import (${total} Spiele gelesen): ` + summary(r) + (unreadable ? `. ${unreadable} nicht lesbar.` : '.'))
    setPasteText('')
    await after()
  })

  const forget = () => run('forget', async () => {
    if (!window.confirm('Alle gelöschten EA-Spiele wieder zum Import freigeben? Bestehende Spiele bleiben unverändert.')) return
    const n = await forgetDeletedEaMatches()
    setMsg(n > 0 ? `${n} gelöschte(s) Spiel(e) freigegeben. Sie werden beim nächsten Import wieder angelegt.` : 'Es gab keine gelöschten Spiele, die freigegeben werden müssten.')
    await after()
  })

  const resolve = (id, action, matchId) => run('resolve', async () => {
    await resolveEaMatch(id, action, matchId)
    await after()
  })

  if (s === undefined) return <div className="card"><p className="muted">Lade EA-Einstellungen …</p></div>
  if (s === null) {
    return (
      <div className="card">
        <h3>EA-Verbindung</h3>
        <p className="notice warn">Die Datenbank-Tabellen fehlen noch. Bitte die SQL-Migration <code>07_phase8_baselines_ea.sql</code> ausführen.</p>
      </div>
    )
  }

  const review = eaMatches.filter((m) => m.state === 'review')
  const exampleUrl = form.club_id.trim()
    ? `https://proclubs.ea.com/api/fc/clubs/matches?platform=${form.platform}&clubIds=${form.club_id.trim()}&matchType=${pasteType}&maxResultCount=10`
    : null

  return (
    <div className="card">
      <h3>EA-Verbindung (Pro Clubs)</h3>
      <p className="muted">
        Es werden keine EA-Zugangsdaten benötigt oder gespeichert, nur die öffentliche Club-ID. Die Schnittstelle ist inoffiziell
        und kann sich ohne Vorwarnung ändern oder Server-Abrufe ablehnen.
      </p>

      <div className="sync-box">
        <div><strong>Letzte erfolgreiche Synchronisation:</strong> {formatSyncTime(s.last_success_at)}</div>
        <div><strong>Letzter Versuch:</strong> {formatSyncTime(s.last_attempt_at)}{s.last_imported > 0 && ` · zuletzt ${s.last_imported} Spiel(e) übernommen`}</div>
        {s.last_error && <div className="notice error">{s.last_error}</div>}
      </div>
      <SyncStatus admin refreshKey={tick} />

      <form className="form" onSubmit={save}>
        <label>
          EA-Club-ID
          <input value={form.club_id} inputMode="numeric" onChange={(e) => setForm({ ...form, club_id: e.target.value })} placeholder="z. B. 1234567" />
        </label>
        <label>
          Plattform
          <select value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value })}>
            {PLATFORMS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
          </select>
        </label>
        <label>
          Wappen-Kennung (optional)
          <input value={form.own_crest} inputMode="numeric" onChange={(e) => setForm({ ...form, own_crest: e.target.value })} placeholder="z. B. 99150608" />
          <small className="muted">
            Wird beim Import automatisch aus den EA-Daten gesetzt. Du kannst sie auch von Hand eintragen. Vorschau: <Crest id={form.own_crest.trim()} size={28} />
          </small>
        </label>
        <div>
          <div className="muted">Welche Spiele übernehmen?</div>
          <div className="chips">
            {MATCH_TYPES.map((t) => (
              <label key={t.key} className="check">
                <input type="checkbox" checked={form.match_types.includes(t.key)} onChange={() => toggleType(t.key)} /> {t.label}
              </label>
            ))}
          </div>
        </div>
        <label className="check">
          <input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
          Automatische Synchronisation einschalten (der Zeitplan läuft nur, solange das aktiv ist)
        </label>
        <div className="form-actions">
          <button className="btn" disabled={busy !== ''}>{busy === 'save' ? 'Speichert …' : 'Einstellungen speichern'}</button>
        </div>
      </form>

      <div className="form-actions left">
        <button className="btn secondary" onClick={test} disabled={busy !== '' || !s.club_id}>{busy === 'test' ? 'Prüft …' : 'Test-Abruf'}</button>
        <button className="btn" onClick={sync} disabled={busy !== '' || !s.club_id}>{busy === 'sync' ? 'Synchronisiert …' : 'Jetzt synchronisieren'}</button>
      </div>
      {!s.club_id && <p className="muted">Speichere zuerst eine Club-ID.</p>}
      {error && <p className="notice error">{error}</p>}
      {msg && <p className="notice ok">{msg}</p>}

      {testOut && (
        <div className="sync-box">
          <strong>Ergebnis des Test-Abrufs (es wurde nichts gespeichert)</strong>
          <ul>
            {Object.entries(testOut.report ?? {}).map(([t, r]) => (
              <li key={t}>{matchTypeLabel(t)}: {r.fetched} Spiele von EA, davon {r.readable} lesbar</li>
            ))}
          </ul>
          {testOut.unreadable > 0 && <p className="notice warn">{testOut.unreadable} Spiel(e) waren nicht lesbar (Format passt nicht).</p>}
          {Object.keys(testOut.sample ?? {}).length > 0 && (
            <details>
              <summary>Technische Details (für die Fehlersuche)</summary>
              <pre className="pre-small">{JSON.stringify(testOut.sample, null, 2)}</pre>
            </details>
          )}
        </div>
      )}

      <div className="form-actions left">
        <button className="btn secondary" onClick={forget} disabled={busy !== ''}>{busy === 'forget' ? 'Gibt frei …' : 'Gelöschte Spiele erneut zulassen'}</button>
      </div>
      <p className="muted">Wenn du importierte Spiele gelöscht hast und sie neu importieren willst, nutze diesen Knopf und danach den Import.</p>

      {review.length > 0 && (
        <div className="sync-box">
          <h4>EA-Spiele zur Prüfung ({review.length})</h4>
          <p className="muted">Diese Spiele konnten nicht eindeutig einem eigenen Spiel zugeordnet werden. Es wurde nichts überschrieben.</p>
          {review.map((m) => (
            <div key={m.ea_match_id} className="review-item">
              <div>
                <strong>{m.opponent_name}</strong> {m.goals_for}:{m.goals_against} · {matchTypeLabel(m.match_type)} · {formatDateTime(m.played_at)}
                <div className="muted">{m.review_reason}</div>
              </div>
              <div className="review-actions">
                <button className="btn small" disabled={busy !== ''} onClick={() => resolve(m.ea_match_id, 'import')}>Als neues Spiel importieren</button>
                <select value={linkChoice[m.ea_match_id] ?? ''} onChange={(e) => setLinkChoice({ ...linkChoice, [m.ea_match_id]: e.target.value })}>
                  <option value="">Mit vorhandenem Spiel verknüpfen …</option>
                  {ownMatches.map((o) => <option key={o.id} value={o.id}>{formatDateTime(o.played_at)} · {o.opponent}</option>)}
                </select>
                <button className="btn small secondary" disabled={busy !== '' || !linkChoice[m.ea_match_id]} onClick={() => resolve(m.ea_match_id, 'link', linkChoice[m.ea_match_id])}>Verknüpfen</button>
                <button className="btn small secondary" disabled={busy !== ''} onClick={() => resolve(m.ea_match_id, 'ignore')}>Ignorieren</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <details className="sync-box">
        <summary>Fallback: EA-Daten manuell einfügen</summary>
        <p className="muted">
          Falls EA Abrufe vom Server blockiert (HTTP 403): Öffne die folgende Adresse in deinem eigenen Browser, kopiere die komplette
          Antwort und füge sie hier ein. Doppelte Spiele werden automatisch erkannt.
        </p>
        <label>
          Spielart
          <select value={pasteType} onChange={(e) => setPasteType(e.target.value)}>
            {MATCH_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
        </label>
        {exampleUrl ? <p><a href={exampleUrl} target="_blank" rel="noopener noreferrer">EA-Adresse in neuem Tab öffnen</a></p> : <p className="muted">Speichere zuerst eine Club-ID.</p>}
        <textarea rows={6} value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder="Antwort von EA hier einfügen (beginnt mit [ )" />
        <div className="form-actions left">
          <button className="btn secondary" disabled={busy !== '' || !pasteText.trim() || !form.club_id.trim()} onClick={importPasted}>{busy === 'paste' ? 'Importiert …' : 'Prüfen und importieren'}</button>
        </div>
      </details>
    </div>
  )
}
