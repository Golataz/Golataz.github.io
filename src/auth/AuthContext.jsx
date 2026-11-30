import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [roles, setRoles] = useState([])
  const [loading, setLoading] = useState(true)

  // Holt die Rollen des eingeloggten Nutzers aus der Tabelle user_roles.
  // Die Datenbank erlaubt jedem nur, seine eigenen Rollen zu lesen (RLS).
  const loadRoles = useCallback(async (userId) => {
    if (!supabase || !userId) {
      setRoles([])
      return
    }
    const { data, error } = await supabase.from('user_roles').select('role').eq('user_id', userId)
    setRoles(error ? [] : data.map((r) => r.role))
  }, [])

  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }

    // Beim Start: Gibt es schon eine gespeicherte Anmeldung?
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session)
      await loadRoles(data.session?.user.id)
      setLoading(false)
    })

    // Danach: Bei jedem Login/Logout informiert uns Supabase.
    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
      // Wichtig: Supabase-Abfragen nicht direkt in diesem Callback ausführen (kann sich blockieren),
      // deshalb mit setTimeout leicht verzögern.
      setTimeout(() => loadRoles(newSession?.user.id), 0)
    })
    return () => sub.subscription.unsubscribe()
  }, [loadRoles])

  const user = session?.user ?? null

  const value = {
    user,
    roles,
    loading,
    hasRole: (role) => roles.includes(role),
    hasAnyRole: (list) => list.some((r) => roles.includes(r)),
    refreshRoles: () => loadRoles(user?.id),
    signOut: () => supabase?.auth.signOut(),
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth muss innerhalb von AuthProvider benutzt werden')
  return ctx
}
