import { Navigate } from 'react-router-dom'
import { useAuth } from './AuthContext.jsx'

// Umschließt Seiten, die nur bestimmte Rollen sehen dürfen.
// Wichtig: Das ist nur die Bedienoberfläche. Die eigentliche Sicherheit erzwingt die Datenbank (RLS).
export default function RequireRole({ roles, children }) {
  const { user, loading, hasAnyRole } = useAuth()

  if (loading) return <p className="card">Lade …</p>
  if (!user) return <Navigate to="/login" replace />
  if (!hasAnyRole(roles)) {
    return <p className="card">Dafür hast du keine Berechtigung. Ein Admin muss dir die passende Rolle geben.</p>
  }
  return children
}
