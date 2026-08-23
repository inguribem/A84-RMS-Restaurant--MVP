# Menú digital (Astro, SSR)

Página pública del menú, una por restaurante, servida en `/<slug>` (el link
o QR que va en las mesas). Lee directo de Supabase con la anon key —
la seguridad la da RLS (`public_read_active_restaurants`,
`public_read_available_menu_items`, etc.), no el backend.

Cada visita corre la consulta en el momento (SSR real, no build estático),
así que un cambio de menú desde el panel se ve con solo **recargar la
página** — la decisión de "recarga manual" del MVP, sin necesitar
websockets ni un paso de rebuild.

## Desarrollo local

Requiere que el stack de Supabase de la raíz del repo esté corriendo
(`supabase start` desde `supabase/`, ver el README de la raíz).

```bash
cd apps/menu
cp .env.example .env
# Completa SUPABASE_URL y SUPABASE_ANON_KEY con lo que imprimió
# `supabase status` (o el README de la raíz)
npm install
npm run dev
```

Abre `http://localhost:4321/la-fonda` o `http://localhost:4321/el-buen-sabor`
(los slugs que siembra `scripts/seed_local.py` en la raíz del repo).

## Build y despliegue (Render)

Es un servicio Node (SSR), no un sitio estático — en Render se despliega
como **Web Service**, no como Static Site:

- **Build command:** `npm install && npm run build`
- **Start command:** `npm run start` (equivalente a `node ./dist/server/entry.mjs`)
- **Variables de entorno:** `SUPABASE_URL`, `SUPABASE_ANON_KEY` (las del
  proyecto Supabase de producción, no las de local)

El adaptador `@astrojs/node` en modo `standalone` ya lee `PORT`/`HOST` del
entorno, que es lo que Render espera.

## Qué falta (fases siguientes)

- Imágenes de platillos: hoy `photo_url` es una URL simple; falta decidir
  si se sirven desde Supabase Storage con una transformación de tamaño, o
  se optimizan en build.
- Un dominio o subruta por restaurante más amigable que `/<slug>` (hoy
  alcanza para el MVP de un solo tenant real).
- Internacionalización de moneda/formato si se sirve fuera de México
  (`currencyFormatter` hoy está fijo a `es-MX`).
