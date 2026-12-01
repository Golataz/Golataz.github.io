import { NavLink, Outlet } from 'react-router-dom'
import { OwnLogo } from './Crest.jsx'
import { useAuth } from '../auth/AuthContext.jsx'
import { supabaseConfigured } from '../lib/supabase.js'

export default function Layout() {
  const { user, hasRole, hasAnyRole } = useAuth()

  return (
    <div className="app">
      <header className="topbar">
        <NavLink to="/" className="brand">
          <OwnLogo size={38} />
          <span>Alle Lieben Tom</span>
        </NavLink>
        <nav className="nav">
          <NavLink to="/" end>Start</NavLink>
          <NavLink to="/kader">Kader</NavLink>
          <NavLink to="/aufstellung">Aufstellung</NavLink>
          <NavLink to="/ergebnisse">Ergebnisse</NavLink>
          <NavLink to="/statistik">Statistiken</NavLink>
          <NavLink to="/taktik">Taktik</NavLink>
          {hasAnyRole(['admin', 'trainer', 'reporter', 'player']) && <NavLink to="/live">Live</NavLink>}
          <NavLink to="/troete">Tröte</NavLink>
          {user ? <NavLink to="/konto">Konto</NavLink> : <NavLink to="/login">Login</NavLink>}
          {hasRole('admin') && <NavLink to="/admin">Admin</NavLink>}
        </nav>
      </header>

      {!supabaseConfigured && (
        <div className="notice error">
          Supabase ist nicht verbunden. Es fehlen die Einstellungen VITE_SUPABASE_URL und VITE_SUPABASE_KEY.
          Login und Rollen funktionieren erst, wenn sie gesetzt sind.
        </div>
      )}

      <main className="content">
        <Outlet />
      </main>

      <footer className="footer">Alle Lieben Tom · EA FC 27 Pro Clubs</footer>
    </div>
  )
}
