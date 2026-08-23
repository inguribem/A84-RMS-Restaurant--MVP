import { defineConfig } from 'astro/config';
import node from '@astrojs/node';

// SSR completo: cada visita consulta Supabase en el momento, así que un
// cambio de menú desde el panel se ve con solo recargar la página (la
// "recarga manual" que decidimos para el MVP) sin necesitar suscripciones
// en tiempo real ni un paso de rebuild.
export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
});
