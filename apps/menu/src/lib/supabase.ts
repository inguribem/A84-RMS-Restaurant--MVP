import { createClient } from '@supabase/supabase-js';

// Este cliente corre SOLO en el servidor (dentro del frontmatter de páginas
// .astro con output: 'server'), nunca se envía al navegador -- por eso las
// variables no llevan el prefijo PUBLIC_. Usa siempre la anon key: la
// seguridad la da RLS (políticas `public_read_active_restaurants`,
// `public_read_available_menu_items`, etc.), no el secreto de la key.
const supabaseUrl = import.meta.env.SUPABASE_URL;
const supabaseAnonKey = import.meta.env.SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Faltan SUPABASE_URL / SUPABASE_ANON_KEY. Copia .env.example a .env y complétalo (ver README).'
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { persistSession: false },
});
