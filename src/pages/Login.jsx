import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase, supabaseConfigured } from '../lib/supabase.js'
import { useAuth } from '../auth/AuthContext.jsx'

export default function Login() {
  const { user, loading } = useAuth()
  const [mode, setMode] = useState('login') // 'login' oder 'register'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  if (!loading && user) return <Navigate to="/konto" replace />

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setInfo('')
    if (!supabaseConfigured) {
      setError('Supabase ist nicht verbunden.')
      return
    }
    if (password.length < 8) {
      setError('Das Passwort braucht mindestens 8 Zeichen.')
      return
    }
    setBusy(true)

    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) setError('Anmeldung fehlgeschlagen: ' + error.message)
    } else {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { username: username.trim() }, // landet über den Datenbank-Trigger im Profil
          emailRedirectTo: window.location.origin + '/',
        },
      })
      if (error) {
        setError('Registrierung fehlgeschlagen: ' + error.message)
      } else if (!data.session) {
        setInfo('Fast geschafft: Wir haben dir eine E-Mail geschickt. Bestätige darin deine Adresse und melde dich dann an.')
      }
    }
    setBusy(false)
  }

  return (
    <section className="card narrow">
      <h2>{mode === 'login' ? 'Anmelden' : 'Registrieren'}</h2>

      <form onSubmit={handleSubmit} className="form">
        {mode === 'register' && (
          <label>
            Anzeigename
            <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="z. B. dein Gamertag" required maxLength={30} />
          </label>
        )}
        <label>
          E-Mail
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </label>
        <label>
          Passwort
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            required
          />
        </label>

        {error && <p className="notice error">{error}</p>}
        {info && <p className="notice ok">{info}</p>}

        <button className="btn" disabled={busy}>
          {busy ? 'Bitte warten …' : mode === 'login' ? 'Anmelden' : 'Konto erstellen'}
        </button>
      </form>

      <p className="muted">
        {mode === 'login' ? 'Noch kein Konto?' : 'Schon registriert?'}{' '}
        <button className="link" type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); setInfo('') }}>
          {mode === 'login' ? 'Jetzt registrieren' : 'Zur Anmeldung'}
        </button>
      </p>
      {mode === 'register' && (
        <p className="muted">Neue Konten haben zunächst keine Rechte. Ein Admin schaltet deine Rolle frei.</p>
      )}
    </section>
  )
}
