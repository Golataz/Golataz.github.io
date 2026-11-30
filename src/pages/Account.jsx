import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { roleLabel } from '../lib/roles.js'

export default function Account() {
  const { user, roles, loading, signOut } = useAuth()
  const [username, setUsername] = useState('')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!user) return
    supabase
      .from('profiles')
      .select('username')
      .eq('id', user.id)
      .single()
      .then(({ data }) => setUsername(data?.username ?? ''))
  }, [user])

  if (loading) return <p className="card">Lade …</p>
  if (!user) return <Navigate to="/login" replace />

  async function save(e) {
    e.preventDefault()
    setMsg('')
    setError('')
    const { error } = await supabase.from('profiles').update({ username: username.trim() }).eq('id', user.id)
    if (error) setError(error.message)
    else setMsg('Gespeichert.')
  }

  return (
    <section className="card narrow">
      <h2>Mein Konto</h2>
      <p><strong>E-Mail:</strong> {user.email}</p>

      <p>
        <strong>Rollen:</strong>{' '}
        {roles.length === 0 ? (
          <span className="muted">Noch keine. Ein Admin muss dich freigeben.</span>
        ) : (
          roles.map((r) => <span key={r} className="chip on">{roleLabel(r)}</span>)
        )}
      </p>

      <form onSubmit={save} className="form">
        <label>
          Anzeigename
          <input value={username} onChange={(e) => setUsername(e.target.value)} maxLength={30} required />
        </label>
        {error && <p className="notice error">{error}</p>}
        {msg && <p className="notice ok">{msg}</p>}
        <button className="btn">Speichern</button>
      </form>

      <button className="btn secondary" onClick={signOut}>Abmelden</button>
    </section>
  )
}
