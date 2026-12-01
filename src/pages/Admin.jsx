import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { ROLES } from '../lib/roles.js'

export default function Admin() {
  const { user, refreshRoles } = useAuth()
  const [users, setUsers] = useState([])
  const [rolesByUser, setRolesByUser] = useState({})
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  // Lädt alle Profile und alle Rollen. Die Datenbank liefert das nur an Admins (RLS).
  const load = useCallback(async () => {
    const [p, r] = await Promise.all([
      supabase.from('profiles').select('id, email, username, created_at').order('created_at', { ascending: false }),
      supabase.from('user_roles').select('user_id, role'),
    ])
    if (p.error || r.error) {
      setError((p.error || r.error).message)
    } else {
      const map = {}
      r.data.forEach((row) => {
        map[row.user_id] = map[row.user_id] || new Set()
        map[row.user_id].add(row.role)
      })
      setUsers(p.data)
      setRolesByUser(map)
    }
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  async function toggleRole(userId, role, hasIt) {
    setBusy(userId + ':' + role)
    setError('')
    const { error } = hasIt
      ? await supabase.from('user_roles').delete().eq('user_id', userId).eq('role', role)
      : await supabase.from('user_roles').insert({ user_id: userId, role, granted_by: user.id })
    if (error) setError(error.message)
    await load()
    if (userId === user.id) await refreshRoles()
    setBusy('')
  }

  if (loading) return <p className="card">Lade …</p>

  const waiting = users.filter((u) => !rolesByUser[u.id]?.size).length

  return (
    <section>
      <p className="card"><Link to="/admin/statistik">→ Statistik-Verwaltung und EA-Verbindung</Link></p>
      <h2>Benutzer und Rollen</h2>
      <p className="muted">
        {users.length} Konten, davon {waiting} ohne Rolle (warten auf Freigabe). Klicke auf eine Rolle, um sie zu vergeben oder zu entziehen.
      </p>
      {error && <p className="notice error">{error}</p>}

      <div className="userlist">
        {users.map((u) => {
          const mine = rolesByUser[u.id] ?? new Set()
          return (
            <article key={u.id} className="card">
              <h3>{u.username || '(ohne Namen)'} {u.id === user.id && <span className="muted">(du)</span>}</h3>
              <p className="muted">{u.email}</p>
              {mine.size === 0 && <p className="notice warn">Wartet auf Freigabe</p>}
              <div className="chips">
                {ROLES.map((r) => {
                  const has = mine.has(r.key)
                  const ownAdmin = u.id === user.id && r.key === 'admin'
                  return (
                    <button
                      key={r.key}
                      className={'chip ' + (has ? 'on' : '')}
                      title={ownAdmin && has ? 'Deine eigene Admin-Rolle kannst du dir nicht selbst entziehen.' : r.desc}
                      disabled={busy !== '' || (ownAdmin && has)}
                      onClick={() => toggleRole(u.id, r.key, has)}
                    >
                      {has ? '✓ ' : ''}{r.label}
                    </button>
                  )
                })}
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
