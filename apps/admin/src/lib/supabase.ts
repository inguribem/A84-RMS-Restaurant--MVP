import { createClient } from '@supabase/supabase-js'

// Se ejecuta en el navegador: la anon key es segura de exponer (RLS decide
// qué puede hacer cada usuario autenticado), nunca la service_role key.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Faltan VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. Copia .env.example a .env y complétalo.'
  )
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
