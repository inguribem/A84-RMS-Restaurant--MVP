# Cocina Digital — contexto para Claude Code

Este proyecto se diseñó y arrancó en una conversación con Claude (Cowork/claude.ai,
proyecto "Restaurante"). Este archivo es el traspaso de contexto para seguir
trabajando desde Claude Code. Léelo completo antes de tocar código.

## Qué es esto

Sistema de restaurante/cafetería ("Cocina Digital") con menú digital, chatbot
de WhatsApp y agente de reservas por IA, diseñado desde el día uno para poder
evolucionar de MVP de un solo restaurante a SaaS multi-tenant sin reescribir
el esquema de datos. El detalle completo de decisiones y alternativas
consideradas vive en `docs/`:

- `docs/ideas-sistema-restaurante.md` — brainstorm inicial de features y
  clasificación del producto (SaaS vertical, híbrido CRM + ERP ligero + capa
  de IA conversacional).
- `docs/arquitectura-sistema-restaurante.md` — arquitectura completa: stack,
  las "dos rutas de acceso a datos", administración de plataforma/módulos/roles,
  auditoría, fases de construcción. **Léelo antes de agregar cualquier
  endpoint o decisión de infraestructura nueva.**
- `docs/modelo-datos-restaurante.md` — el modelo de datos completo en SQL,
  con el razonamiento detrás de cada trigger y política de RLS. **Léelo antes
  de tocar cualquier migración.**

## Estructura del repo

```
cocina-digital/
├── CLAUDE.md                    # este archivo
├── docs/                        # docs de diseño (ver arriba)
├── supabase/migrations/         # modelo de datos: 10 migraciones SQL, ya probadas
├── scripts/                     # seed_local.py, verify_local.sql
└── apps/
    ├── menu/                    # menú digital público (Astro, SSR) — implementado
    ├── api/                     # backend/agente (FastAPI) — rutas de menú + agente implementadas, falta el agente de WhatsApp real
    └── admin/                   # panel de administración (React + Vite) — MVP: login + CRUD de menú implementado
```

## Estado real de la implementación (no confundir con el diseño en docs/)

- **Modelo de datos (`supabase/migrations/`):** implementado y verificado
  end-to-end contra Docker Desktop real (Postgres + Auth + Storage vía
  Supabase CLI local, no un shim). Aislamiento por `restaurant_id`, RLS para
  `anon`/`authenticated`/`app_agent`, triggers de auditoría, tabla `events`
  append-only, y (desde `20260823090010_storage.sql`) el bucket
  `menu-photos` con sus políticas. **Bug real encontrado y corregido:**
  `set_audit_fields()` y `log_event()` llamaban `auth.uid()` como
  `SECURITY INVOKER`; el rol que corre las migraciones (`postgres`) no tiene
  `GRANT OPTION` sobre el esquema `auth` (propiedad de `supabase_auth_admin`)
  para poder concederle `usage` a `app_agent`, así que ese grant en
  `0002_roles.sql` fallaba en silencio y cualquier escritura vía `app_agent`
  reventaba con "permission denied for schema auth". Se marcaron ambas
  funciones `SECURITY DEFINER`. Si reescribes esas funciones, no lo
  reintroduzcas.
- **`apps/menu` (Astro):** implementado y probado en runtime contra Supabase
  local con datos: `/la-fonda` y `/el-buen-sabor` muestran el menú esperado,
  aislado por restaurante, y 404 real en slugs inexistentes.
- **`apps/api` (FastAPI):** ruta simple completa para menú
  (`app/routers/menu.py` — CRUD de categorías/platillos + subida de fotos a
  Supabase Storage) y `restaurants.py`; ruta pesada (`agent.py` + `db.py`)
  sigue siendo solo el mecanismo (`SET LOCAL` + `agent_session`), falta la
  lógica real del agente. CORS agregado (`config.cors_origins`) para que el
  panel admin pueda llamarla desde otro origen. **Bug real encontrado y
  corregido:** `client.postgrest.auth(token)` en `deps.py` NO propaga el JWT
  al subcliente de Storage de `supabase-py` (usa headers capturados aparte
  en `client.storage._headers`) — sin fijarlo a mano ahí, toda subida de
  foto salía autenticada como `anon` y las políticas de RLS de
  `storage.objects` la rechazaban. No hay API pública para esto en
  supabase-py 2.x todavía; si actualizas la librería, revisa que este
  workaround siga siendo necesario.
- **`apps/admin` (React + Vite):** ya tiene el shell de RMS real, no es una
  app de una sola pantalla — `AppShell.tsx` + `Sidebar.tsx` con un array de
  configuración de navegación; "Menú" es el único módulo funcional hoy,
  "Reservas" y "Súper admin" ya están en el sidebar como placeholders
  deshabilitados ("Pronto") para cuando se implementen (no hace falta crear
  el sidebar de nuevo, solo sacarlos de `comingSoon` en `Sidebar.tsx` y
  agregar su ruta). El CRUD de menú usa el patrón tabla-en-card + modal de
  alta/edición (`Modal.tsx`, `Badge.tsx`), no edición inline — estructura
  tomada como referencia de
  `~/vscode/github_inguribem/tksolutions-demo-coworking/frontend` (paleta
  de color propia, no la de ese proyecto). Probado end-to-end con
  Playwright: login, crear/editar/eliminar categorías y platillos, subida
  de fotos, aislamiento por restaurante confirmado con `owner@lafonda.dev`
  y `owner@elbuensabor.dev`. **El menú digital público (`apps/menu`,
  Astro) es un proyecto aparte, no se toca desde el panel.** Falta:
  permisos por rol (`owner`/`manager`/`staff` — hoy los tres tienen los
  mismos permisos sobre el menú). Ver `apps/admin/README.md`.

## Reglas de diseño que ya se decidieron (no las reabras sin razón nueva)

1. **Multi-tenancy:** toda tabla de negocio lleva `restaurant_id` (excepto
   `restaurants`, que es el propio inquilino) + RLS habilitado desde el día
   uno, aunque solo haya un restaurante real. Agregar un segundo cliente es
   un alta de datos, no una migración.
2. **Nunca usar `service_role` desde el backend.** Tiene `BYPASSRLS`. El
   backend (FastAPI/SQLAlchemy) se conecta con el rol propio `app_agent`
   (sin bypass), definido en `supabase/migrations/20260823090002_roles.sql`.
3. **Dos rutas de acceso a datos**, no una: "simple" (`supabase-py` + JWT del
   usuario, deja que RLS decida) para lecturas/escrituras directas de una
   tabla; "pesada" (SQLAlchemy + rol `app_agent` + `SET LOCAL
   app.current_restaurant_id`/`app.current_actor_id`/`app.current_actor_type`
   **por cada transacción**, nunca una sola vez por conexión del pool) para
   orquestación multi-tabla, el agente de IA, webhooks de pago. Ver la tabla
   completa en `docs/arquitectura-sistema-restaurante.md`.
4. **Auditoría automática, nunca manual.** `created_at/created_by/modified_at/modified_by`
   los llena un trigger de Postgres (`set_audit_fields()`), la aplicación
   jamás los asigna a mano. Usa `clock_timestamp()`, no `now()` (bug real ya
   encontrado: `now()` se congela al inicio de la transacción). Si no hay
   actor identificable (`auth.uid()` ni `app.current_actor_id`), el trigger
   rechaza el insert — es intencional.
5. **`events` es append-only de verdad**, incluso para `app_agent`
   (`revoke update, delete`). Un trigger genérico (`log_event()`) captura
   cada insert/update/delete de las tablas de negocio en JSON. Pendiente de
   decidir antes de producción: redactar columnas sensibles
   (`customers`/`payments`) del payload, y particionado/retención cuando
   crezca con varios restaurantes activos.
6. **Roles de negocio (`owner`/`manager`/`staff` en `restaurant_staff.role`)
   se validan en FastAPI, no en RLS.** RLS solo resuelve "¿este restaurante
   es tuyo?" — la misma política para los tres roles. Mezclar reglas de
   negocio dentro de RLS las vuelve difíciles de mantener.
7. **Súper admin de la plataforma** (activar/desactivar restaurantes,
   gestionar usuarios) es una tabla `platform_admins` + función
   `is_platform_admin()` que se agrega con `or` a las políticas existentes de
   `restaurants`/`restaurant_staff`/`restaurant_features` — deliberadamente
   NO se extiende a `reservations`/`customers`/`messages` (el súper admin no
   ve datos operativos de los clientes de cada restaurante).
8. **Features por cliente son datos, no código:** tablas `features` +
   `restaurant_features`. El agente arma dinámicamente la lista de tools que
   le da a Claude según qué esté encendido para ese restaurante.
9. **MVP acepta "recarga manual"** para ver cambios de menú (sin
   WebSockets/realtime) — el menú en Astro SSR ya cumple esto de forma
   natural (cada visita es una consulta fresca).

## Bugs ya encontrados y corregidos (no los reintroduzcas)

Están reflejados en el SQL de `supabase/migrations/`, pero si reescribes algo
de esto, revisa que sigan corregidos:

1. `log_event()` fallaba en `restaurants` (no tiene columna `restaurant_id`)
   y en `restaurant_features` (llave primaria compuesta, sin columna `id`) —
   arreglado extrayendo `restaurant_id`/`id` vía `to_jsonb(...) ->> '...'`
   en vez de acceso directo al campo.
2. `authenticated` necesita `grant insert` + política de RLS sobre `events`
   (no solo `app_agent`), porque el trigger de log también se dispara
   cuando el panel admin escribe.
3. `now()` → `clock_timestamp()` en `set_audit_fields()` (ver regla 4 arriba).
4. El trigger de auditoría debe rechazar el insert si no hay actor
   resoluble, no dejar `created_by` en null silenciosamente.

## Cómo correr todo localmente (Docker Desktop + Supabase CLI)

Ver el README de la raíz (`README.md`) para el paso a paso completo. Resumen:

```bash
# 1. Modelo de datos
cd supabase && supabase init && supabase start   # requiere Docker Desktop corriendo
cd .. && pip install -r requirements.txt
export SUPABASE_SERVICE_ROLE_KEY='<de supabase status>'
python scripts/seed_local.py

# 2. Menú digital
cd apps/menu && cp .env.example .env   # completa con SUPABASE_URL/SUPABASE_ANON_KEY
npm install && npm run dev             # http://localhost:4321/la-fonda

# 3. API
cd apps/api && cp .env.example .env    # completa DATABASE_URL/SUPABASE_URL/SUPABASE_ANON_KEY/AGENT_ACTOR_ID/CORS_ORIGINS
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# 4. Panel admin
cd apps/admin && cp .env.example .env  # completa VITE_SUPABASE_URL/VITE_SUPABASE_ANON_KEY/VITE_API_URL
npm install && npm run dev             # http://localhost:5173
```

`AGENT_ACTOR_ID` (en `apps/api/.env`) debe ser el uuid del usuario "agent"
que imprime `seed_local.py` — sin esto, `apps/api/app/routers/agent.py`
responde 500 a propósito (ver el comentario en ese archivo).

## Próximos pasos (en orden sugerido)

1. **Contrato de tools del agente de WhatsApp:** definir las funciones que
   se le dan a Claude vía tool use (`consultar_disponibilidad`,
   `crear_reserva`, `buscar_platillo`, etc.), construidas dinámicamente
   según `restaurant_features`. Implementar en `apps/api/app/routers/agent.py`
   reemplazando el placeholder actual.
2. **Registrar conversaciones:** el flujo de WhatsApp debe escribir en
   `conversations`/`messages`, no solo en `customers`.
3. **Webhook real de WhatsApp Cloud API/Twilio** (hoy `agent.py` expone un
   endpoint de prueba genérico, no un webhook real).
4. **Panel admin — permisos por rol:** `owner`/`manager`/`staff` hoy tienen
   los mismos permisos de CRUD sobre el menú; falta la dependencia en
   FastAPI que restrinja según `restaurant_staff.role` (ver regla 6 más
   abajo).
5. **Panel admin — vista de reservas y área de súper admin** (protegida por
   `platform_admins`): activar/desactivar restaurantes, gestionar
   `restaurant_features`.
6. **Antes de producción:** decidir redacción de `events.payload` para
   `customers`/`payments`, y particionado/retención de `events`.

## Convenciones a mantener

- Español para nombres de columnas/tablas conceptuales en comentarios y
  docs; el código (variables, funciones) puede ir en inglés donde ya está
  así (ej. `agent_session`, `set_audit_fields`).
- Cualquier tabla nueva de negocio necesita: `restaurant_id` (si aplica),
  las 4 columnas de auditoría, RLS habilitado con políticas para los roles
  que correspondan, y (si se quiere loguear) el trigger `log_event()`.
- No agregar lógica de negocio (permisos por rol, validaciones) dentro de
  políticas de RLS — eso vive en FastAPI.
- Actualiza `docs/arquitectura-sistema-restaurante.md` y
  `docs/modelo-datos-restaurante.md` cuando tomes una decisión de diseño
  nueva o cambies una de las que ya están documentadas, igual que se hizo
  hasta ahora — son la fuente de verdad del "por qué", no solo el código.
