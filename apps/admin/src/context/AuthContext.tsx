import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { api } from '../lib/api'

interface Restaurant {
  id: string
  slug: string
  name: string
  is_active: boolean
}

interface AuthContextValue {
  session: Session | null
  loading: boolean
  restaurants: Restaurant[]
  restaurantId: string | null
  setRestaurantId: (id: string) => void
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [restaurants, setRestaurants] = useState<Restaurant[]>([])
  const [restaurantId, setRestaurantIdState] = useState<string | null>(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
      if (!newSession) {
        setRestaurants([])
        setRestaurantIdState(null)
      }
    })
    return () => subscription.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) return
    // GET /restaurants/mine ya existe (ruta "simple", ver apps/api/app/routers/restaurants.py)
    // -- RLS decide qué restaurantes ve este usuario, el panel no filtra nada.
    api.get('/restaurants/mine').then((data: Restaurant[]) => {
      setRestaurants(data)
      setRestaurantIdState((current) => current ?? data[0]?.id ?? null)
    })
  }, [session])

  async function signOut() {
    await supabase.auth.signOut()
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        loading,
        restaurants,
        restaurantId,
        setRestaurantId: setRestaurantIdState,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return ctx
}
