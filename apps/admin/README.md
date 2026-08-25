# Panel de administración (React + Vite)

SPA del RMS "Cocina Digital": un shell con sidebar de navegación
(`src/components/AppShell.tsx` + `Sidebar.tsx`) donde cada módulo del
sistema es una ruta propia. Hoy solo hay uno funcional, **Menú**
(categorías, platillos, precio/descripción/disponibilidad, fotos); el
sidebar ya muestra "Reservas" y "Súper admin" como placeholders
deshabilitados ("Pronto") para que el panel se lea como lo que es —un RMS
completo en construcción, no una app de un solo propósito. Estructura y
patrones (shell, cards, tabla + modal de alta/edición, badges de estado)
tomados de `~/vscode/github_inguribem/tksolutions-demo-coworking/frontend`
como referencia; la paleta de color es la propia de Cocina Digital, no la
de ese proyecto.

Login directo contra Supabase Auth; todas las operaciones de datos pasan
por `apps/api` (FastAPI), que reenvía el JWT del usuario a `supabase-py` —
RLS decide qué restaurante ve cada quien, el panel no filtra nada (ver la
ruta "simple" en `docs/arquitectura-sistema-restaurante.md`).

**El menú digital público (`apps/menu`, Astro) es un proyecto aparte y no
se toca desde aquí** — este panel es la herramienta interna del staff, no
lo que ve el comensal.

## Desarrollo local

Requiere el stack de Supabase de la raíz del repo corriendo (`supabase start`,
incluye la migración `20260823090010_storage.sql` que crea el bucket
`menu-photos`) y `apps/api` corriendo en paralelo con `CORS_ORIGINS`
incluyendo `http://localhost:5173`.

```bash
cd apps/admin
cp .env.example .env
# Completa VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY con lo que imprimió
# `supabase status`, y VITE_API_URL con la URL de apps/api (local: :8000)
npm install
npm run dev
```

Abre `http://localhost:5173` e inicia sesión con alguno de los usuarios que
siembra `scripts/seed_local.py` (contraseña `dev-only-not-real` para todos):

- `owner@lafonda.dev` — dueño de La Fonda
- `owner@elbuensabor.dev` — dueño de El Buen Sabor

## Build y despliegue (Render)

Static Site (no necesita servidor, es una SPA compilada a archivos estáticos):

- **Build command:** `npm install && npm run build`
- **Publish directory:** `dist`
- **Variables de entorno:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`,
  `VITE_API_URL` (las del proyecto Supabase y la API de producción, no las
  de local). Las variables `VITE_*` se hornean en el build de Vite —
  cualquier cambio requiere un nuevo build, no solo reiniciar el servicio.

## Qué falta (fases siguientes)

- Distinguir permisos por rol (`owner`/`manager`/`staff` en
  `restaurant_staff.role`): hoy los tres pueden editar todo el menú. La
  regla de diseño (ver `CLAUDE.md`) es que `staff` no debería poder editar
  precios — falta implementarla como una dependencia en FastAPI, no en RLS.
- Vista de reservas — activar el placeholder "Reservas" del sidebar
  (`src/components/Sidebar.tsx`, array `comingSoon`) con su ruta y página
  reales.
- Área de súper admin (activar/desactivar restaurantes, gestionar
  `restaurant_features`), protegida por `platform_admins` — mismo
  mecanismo: sacar "Súper admin" de `comingSoon` en `Sidebar.tsx` y
  agregar su ruta.
- Registro/invitación de nuevo staff para un restaurante (hoy solo existe
  vía `seed_local.py` o SQL directo).
