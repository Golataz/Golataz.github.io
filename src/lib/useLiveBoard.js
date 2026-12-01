import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase.js'
import { uid } from './tactics.js'
import { MAX_NOTE, applyRow, diffBoard, emptyBoard, getItems, getSession, itemsToState, writeItems } from './live.js'

const DRAG_INTERVAL = 50 // ms: wie oft die Position beim Ziehen an die anderen gesendet wird
const RESYNC_DELAY = 500 // ms nach der letzten eigenen Änderung: Stand mit der Datenbank abgleichen
const POLL_INTERVAL = 10000 // ms: Sicherheitsnetz, falls Realtime Ereignisse verpasst
const NOTE_DELAY = 600

const TEAM_ROLES = ['admin', 'trainer', 'reporter', 'player']

// Verbindet ein Live-Board mit Supabase Realtime.
//  - Elemente (Spieler/Pfeile) werden einzeln in der Datenbank gespeichert und per Postgres Changes verteilt.
//  - Beim Ziehen werden die Positionen nur flüchtig per Broadcast verschickt (flüssig, ohne Datenbank);
//    gespeichert wird die Endposition beim Loslassen.
//  - Der Teilnehmer, der gerade zieht, bekommt für diesen Marker keine fremden Updates (kein Zurückspringen).
//  - Nach jeder eigenen Änderung wird kurz mit der Datenbank abgeglichen: Es gilt immer der zuletzt bestätigte Stand.
export function useLiveBoard(sessionId, user, hasAnyRole) {
  const [session, setSession] = useState(null)
  const [state, setState] = useState({ board: emptyBoard(), note: '' })
  const [status, setStatus] = useState('loading') // loading | connected | reconnecting
  const [online, setOnline] = useState(1)
  const [error, setError] = useState('')
  const [writeError, setWriteError] = useState('')
  const [gone, setGone] = useState(false)
  const [reconnectKey, setReconnectKey] = useState(0)

  const stateRef = useRef(state)
  const sessionRef = useRef(null)
  const clientId = useRef(uid())
  const dragging = useRef(new Set())
  const pending = useRef(new Map()) // Element-ID -> Anzahl noch nicht bestätigter eigener Änderungen
  const chain = useRef(Promise.resolve())
  const channelRef = useRef(null)
  const statusRef = useRef('loading')
  const noteDirty = useRef(false)
  const noteTimer = useRef(null)
  const resyncTimer = useRef(null)
  const lastDrag = useRef({ t: 0, timer: null, payload: null })
  const loadRef = useRef(null)
  const alive = useRef(true)

  const commit = useCallback((next) => {
    stateRef.current = next
    setState(next)
  }, [])

  const setStat = useCallback((s) => {
    statusRef.current = s
    setStatus(s)
  }, [])

  // ---------- Laden / Abgleichen ----------
  const load = useCallback(async () => {
    try {
      const [s, rows] = await Promise.all([getSession(sessionId), getItems(sessionId)])
      if (!alive.current) return
      if (!s) { setGone(true); return }
      sessionRef.current = s
      setSession(s)
      const fresh = itemsToState(rows)
      // Lokal gezogene Marker und gerade getippte Notiz nicht überschreiben
      const cur = stateRef.current
      const players = fresh.board.players.map((p) => (dragging.current.has(p.id) ? cur.board.players.find((x) => x.id === p.id) ?? p : p))
      commit({ board: { ...fresh.board, players }, note: noteDirty.current || pending.current.has('note') ? cur.note : fresh.note })
      setError('')
    } catch (err) {
      if (alive.current) setError(err.message)
    }
  }, [sessionId, commit])
  loadRef.current = load

  const scheduleResync = useCallback(() => {
    clearTimeout(resyncTimer.current)
    resyncTimer.current = setTimeout(() => {
      if (pending.current.size === 0 && dragging.current.size === 0) loadRef.current?.()
    }, RESYNC_DELAY)
  }, [])

  // ---------- Schreiben ----------
  const enqueue = useCallback((items) => {
    if (items.length === 0) return
    for (const it of items) pending.current.set(it.id, (pending.current.get(it.id) ?? 0) + 1)
    const payload = items.map((it) => ({ ...it, data: it.deleted ? it.data : { ...it.data, c: clientId.current } }))
    chain.current = chain.current
      .then(() => writeItems(sessionId, payload))
      .then(() => setWriteError(''))
      .catch((err) => {
        setWriteError(err.message)
        loadRef.current?.() // Stand der Datenbank wiederherstellen
      })
      .finally(() => {
        for (const it of items) {
          const n = (pending.current.get(it.id) ?? 1) - 1
          if (n <= 0) pending.current.delete(it.id)
          else pending.current.set(it.id, n)
        }
        scheduleResync()
      })
  }, [sessionId, scheduleResync])

  const canEdit = !!session && session.status === 'active' &&
    (hasAnyRole(['admin', 'trainer']) || (session.edit_mode === 'all' && hasAnyRole(TEAM_ROLES)))
  const canEditRef = useRef(false)
  canEditRef.current = canEdit

  const sendDrag = useCallback((id, x, y) => {
    const ld = lastDrag.current
    ld.payload = { id, x, y, c: clientId.current }
    const send = () => {
      ld.t = Date.now()
      ld.timer = null
      if (channelRef.current && statusRef.current === 'connected' && ld.payload) {
        channelRef.current.send({ type: 'broadcast', event: 'drag', payload: ld.payload })
      }
    }
    const wait = DRAG_INTERVAL - (Date.now() - ld.t)
    if (wait <= 0) send()
    else if (!ld.timer) ld.timer = setTimeout(send, wait)
  }, [])

  // Änderung am Board (kommt von TacticsBoard oder von den Bedienelementen)
  const apply = useCallback((next) => {
    if (!canEditRef.current) return
    const cur = stateRef.current
    const nb = typeof next === 'function' ? next(cur.board) : next
    if (!nb || nb === cur.board) return
    const diff = diffBoard(cur.board, nb)
    commit({ ...cur, board: nb })
    const toWrite = []
    for (const it of diff) {
      if (it.type === 'marker' && !it.deleted && dragging.current.has(it.id)) sendDrag(it.id, it.data.x, it.data.y)
      else toWrite.push(it)
    }
    enqueue(toWrite)
  }, [commit, enqueue, sendDrag])

  const dragStart = useCallback((id) => { dragging.current.add(id) }, [])
  const dragEnd = useCallback((id) => {
    dragging.current.delete(id)
    const ld = lastDrag.current
    clearTimeout(ld.timer)
    ld.timer = null
    ld.payload = null
    if (!canEditRef.current) return
    const m = stateRef.current.board.players.find((p) => p.id === id)
    if (m) enqueue([{ id: m.id, type: 'marker', data: { kind: m.kind, playerId: m.playerId ?? null, label: m.label, x: Math.round(m.x * 1e4) / 1e4, y: Math.round(m.y * 1e4) / 1e4 }, deleted: false }])
  }, [enqueue])

  const setNote = useCallback((text) => {
    if (!canEditRef.current) return
    const t = text.slice(0, MAX_NOTE)
    commit({ ...stateRef.current, note: t })
    noteDirty.current = true
    clearTimeout(noteTimer.current)
    noteTimer.current = setTimeout(() => {
      noteDirty.current = false
      enqueue([{ id: 'note', type: 'meta', data: { text: stateRef.current.note }, deleted: false }])
    }, NOTE_DELAY)
  }, [commit, enqueue])

  // ---------- Realtime ----------
  useEffect(() => {
    alive.current = true
    if (!supabase || !sessionId) return undefined
    let closedByUs = false
    setStat('loading')

    const ch = supabase.channel('live-board:' + sessionId, { config: { presence: { key: user?.id ?? uid() }, broadcast: { self: false } } })
    channelRef.current = ch

    ch.on('postgres_changes', { event: '*', schema: 'public', table: 'live_items', filter: 'session_id=eq.' + sessionId }, (payload) => {
      if (payload.eventType === 'DELETE') return // Elemente werden erst als gelöscht markiert; das sehen wir schon
      const row = payload.new
      if (!row?.id) return
      if (row.data?.c === clientId.current) return // eigenes Echo, bereits angewendet
      if (dragging.current.has(row.id) || pending.current.has(row.id)) return // lokal gerade in Arbeit
      if (row.id === 'note' && noteDirty.current) return
      commit(applyRow(stateRef.current, row))
    })
    ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'live_sessions', filter: 'id=eq.' + sessionId }, (payload) => {
      if (!payload.new?.id) return
      const s = { ...sessionRef.current, ...payload.new }
      sessionRef.current = s
      setSession(s)
    })
    ch.on('broadcast', { event: 'drag' }, ({ payload }) => {
      if (!payload || payload.c === clientId.current) return
      if (dragging.current.has(payload.id) || pending.current.has(payload.id)) return
      const x = Number(payload.x)
      const y = Number(payload.y)
      if (!Number.isFinite(x) || !Number.isFinite(y)) return
      const cur = stateRef.current
      if (!cur.board.players.some((p) => p.id === payload.id)) return
      const cl = (v) => Math.min(1, Math.max(0, v))
      commit({ ...cur, board: { ...cur.board, players: cur.board.players.map((p) => (p.id === payload.id ? { ...p, x: cl(x), y: cl(y) } : p)) } })
    })
    ch.on('broadcast', { event: 'closed' }, () => setGone(true))
    ch.on('presence', { event: 'sync' }, () => setOnline(Math.max(1, Object.keys(ch.presenceState()).length)))

    ch.subscribe((s) => {
      if (closedByUs) return
      if (s === 'SUBSCRIBED') {
        setStat('connected')
        ch.track({ at: Date.now() })
        load() // bei jedem (Wieder-)Verbinden den kompletten Stand neu holen
      } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') {
        setStat('reconnecting') // supabase-js versucht die Verbindung automatisch wiederherzustellen
      }
    })

    const onOffline = () => setStat('reconnecting')
    const onOnline = () => setReconnectKey((k) => k + 1)
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      if (statusRef.current !== 'connected') setReconnectKey((k) => k + 1)
      else loadRef.current?.()
    }
    window.addEventListener('offline', onOffline)
    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onVisible)
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible' && pending.current.size === 0 && dragging.current.size === 0) loadRef.current?.()
    }, POLL_INTERVAL)

    return () => {
      alive.current = false
      closedByUs = true
      clearInterval(poll)
      clearTimeout(resyncTimer.current)
      clearTimeout(noteTimer.current)
      clearTimeout(lastDrag.current.timer)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisible)
      // ausstehende Notiz noch senden
      if (noteDirty.current && canEditRef.current) {
        noteDirty.current = false
        writeItems(sessionId, [{ id: 'note', type: 'meta', data: { text: stateRef.current.note, c: clientId.current }, deleted: false }]).catch(() => {})
      }
      supabase.removeChannel(ch)
      channelRef.current = null
    }
  }, [sessionId, user?.id, reconnectKey, load, commit, setStat])

  const reconnect = useCallback(() => setReconnectKey((k) => k + 1), [])

  // Sagt allen Teilnehmern Bescheid, dass die Besprechung gelöscht wird
  const announceClosed = useCallback(async () => {
    try {
      await channelRef.current?.send({ type: 'broadcast', event: 'closed', payload: {} })
    } catch { /* egal */ }
  }, [])

  return {
    session, board: state.board, note: state.note, status, online, error, writeError, gone, canEdit,
    apply, dragStart, dragEnd, setNote, reconnect, reload: load, announceClosed, clearWriteError: () => setWriteError(''),
    isTrainer: hasAnyRole(['admin', 'trainer']),
  }
}
