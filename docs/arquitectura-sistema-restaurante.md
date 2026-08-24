# Arquitectura del Sistema — "Cocina Digital"

_Actualizado el 2026-08-23. Versión visual (diagrama + tablas) publicada como artefacto: https://claude.ai/code/artifact/696bb3c2-0d03-4a24-950d-28819b531816. El modelo de datos completo (tablas SQL + políticas RLS) vive en `docs/modelo-datos-restaurante.md`._

## Estado de la implementación

El repositorio ya contiene, además del modelo de datos, las tres piezas probadas end-to-end contra Supabase local (Docker Desktop):

- **`apps/menu`** — el menú digital público en Astro (SSR), tal como se describe más abajo: cada visita consulta Supabase con la anon key, RLS decide qué es público, y "recargar la página" es literalmente cómo se ve un cambio de menú (no hay build de por medio). Probado sirviendo `/la-fonda` y `/el-buen-sabor` con datos reales, aislamiento por restaurante y 404 en slugs inexistentes.
- **`apps/api`** — las dos rutas de acceso a datos ya cableadas y probadas: `app/routers/restaurants.py` + `app/routers/menu.py` (ruta simple, `supabase-py` + JWT del usuario — incluye CRUD de categorías/platillos y subida de fotos a Supabase Storage) y `app/routers/agent.py` + `app/db.py` (ruta pesada, rol `app_agent` + `SET LOCAL` por transacción). Falta la lógica real del agente (tool use con Claude, contrato de tools, webhook de WhatsApp) — eso es la siguiente fase.
- **`apps/admin`** — panel en React + Vite, MVP: login contra Supabase Auth y CRUD de menú (categorías, platillos, disponibilidad, fotos), probado con usuarios reales y aislamiento por restaurante confirmado. Pendiente: permisos por rol, vista de reservas, área de súper admin.

## Decisiones de partida

- **Escala:** MVP para un solo restaurante, con el modelo de datos preparado desde el día uno para escalar a SaaS multi-tenant sin reescritura.
- **Stack:** React + Vite (panel admin), Astro con SSR (menú público), FastAPI (Python) para la lógica de negocio y el agente.
- **Infraestructura:** todo en Render — frontend(s) y backend en un mismo proveedor, mínima carga de DevOps.
- **Canal conversacional:** WhatsApp Business API como canal principal del chatbot y del agente de reservas.

## Por qué este cambio de stack (frente a la propuesta inicial con Next.js/Node/Vercel)

- **FastAPI en vez de Node para el backend:** el ecosistema Python para agentes de IA y tool use está más maduro (SDK de Anthropic, Pydantic para los esquemas de herramientas); FastAPI es async nativo, ideal para webhooks de WhatsApp y llamadas al modelo.
- **Panel admin en React + Vite:** es una herramienta interna (login de staff), no necesita SEO ni renderizado en servidor — una SPA da la experiencia de desarrollo más simple.
- **Menú público en Astro (SSR), no en la misma SPA:** el comensal llega por QR o link de WhatsApp, a veces con conexión débil, y comparte el link — Astro renderiza en servidor para que cargue rápido y para que la vista previa (título/imagen) se vea bien al compartirse. Esta es la única pieza que se mantuvo separada del resto del frontend.
- **Render como proveedor único:** aloja el panel admin (static site), el menú público (Astro SSR) y el backend FastAPI bajo una misma cuenta, con Render Cron Jobs para tareas programadas — simplifica logs, variables de entorno y despliegues frente a repartir el stack entre varios proveedores.
- **Supabase se mantiene, pero solo como Postgres administrado (+ Auth):** ya no se usa su cliente ni su capa de RLS automática vía JWT inyectado para toda la lógica del backend, porque FastAPI también orquesta al agente de IA. Ver la sección "Dos rutas de acceso a datos" — sí se recupera el RLS automático para las operaciones simples.

## Flujo de una solicitud (resumen del diagrama)

Tres puntos de entrada convergen en un mismo backend:
- **Comensal por web/QR** → Menú digital (Astro, SSR) → API backend (FastAPI)
- **Comensal por WhatsApp** → webhook → Agente IA (Claude + tool use: consultar disponibilidad, crear reserva, buscar platillo) → API backend (FastAPI)
- **Dueño/gerente** → Panel admin (React + Vite) → API backend (FastAPI)

El API backend fija el `restaurant_id` en cada request antes de leer/escribir en una única base de datos PostgreSQL. Un canal lateral de integraciones (pagos, recordatorios) se conecta al backend de forma desacoplada.

## Dos rutas de acceso a datos dentro de FastAPI

No todas las rutas de FastAPI necesitan la misma potencia. Cuando la pregunta es solo "¿este usuario puede ver o tocar esta fila?", conviene recuperar el RLS automático de Supabase en vez de reescribirlo a mano; cuando la pregunta es "¿qué hago con esto y en qué orden?", esa automatización no alcanza y hace falta el camino con control total.

| Ruta | Quién la usa | Rol de Postgres | Cómo se aísla por restaurante |
|---|---|---|---|
| Simple — usuario autenticado | Panel admin (staff con sesión de Supabase Auth) | `authenticated` | FastAPI reenvía el JWT del usuario a `supabase-py`; la política de RLS lo lee directo del token, sin código adicional |
| Simple — pública/anónima | Menú digital (comensal sin login) | `anon` | `supabase-py` con la clave `anon`; una política de RLS distinta permite solo lectura de datos publicados, filtrada por el restaurante de la URL |
| Pesada — agente y orquestación | Agente de WhatsApp, webhooks de pago, creación de reservas | `app_agent` (rol propio, sin `bypassrls` — el `service_role` de Supabase salta el RLS por completo y no serviría aquí) | SQLAlchemy con conexión directa; FastAPI fija `SET LOCAL app.current_restaurant_id` al abrir cada transacción |

**Una misma política, dos mecanismos:** cada política de RLS se escribe una sola vez por tabla, pero comprueba cualquiera de las dos fuentes de identidad — el claim `restaurant_id` del JWT cuando la conexión viene de `supabase-py` (rutas simples), o la variable de sesión `app.current_restaurant_id` cuando viene de la conexión de `app_agent` (ruta pesada). Así ninguna ruta queda sin cobertura, aunque cada una llegue a Postgres por un camino distinto.

**Regla práctica para decidir la ruta:** si el endpoint es una lectura o escritura directa de una sola tabla (o un join simple) y su único filtro de negocio es "pertenece a este restaurante", va por `supabase-py`. Si el endpoint llama a Claude, a la API de WhatsApp, a Stripe, o encadena varias validaciones antes de decidir qué escribir, va por SQLAlchemy con el rol `app_agent`.

**Ejemplos de cada lado:**
- *Simple (supabase-py):* listar/editar platillos del menú, ver la agenda de reservas del día en el panel, cancelar una reserva manualmente desde el panel, leer/actualizar el perfil de un cliente, leer horarios y configuración del restaurante, guardar una reseña.
- *Pesada (SQLAlchemy + app_agent):* el flujo completo de una reserva por WhatsApp (interpretar el mensaje, cruzar disponibilidad de mesas y horarios, crear la reserva, confirmar y programar el recordatorio), el cobro de depósito para grupos grandes (Stripe + estado pendiente hasta el webhook de confirmación), y la decisión de escalar una conversación a un humano.

`apps/api/app/routers/restaurants.py` y `apps/api/app/routers/agent.py` son el esqueleto real de cada lado — `agent.py` todavía no tiene la lógica del agente, solo el mecanismo de `agent_session`/`SET LOCAL`.

Ver `docs/modelo-datos-restaurante.md` para las tablas SQL completas y ejemplos reales de estas políticas.

## Administración de la plataforma y control por cliente

**Súper admin (el equipo que opera la plataforma, no el restaurante):** activar/desactivar restaurantes y gestionar usuarios de cada cliente no lo resuelve ninguna de las tres rutas de arriba, porque por diseño ninguna puede ver más de un restaurante a la vez. Se agrega una tabla `platform_admins` y una función `is_platform_admin()`, y las políticas de `restaurants`, `restaurant_staff` y `restaurant_features` se extienden con `or is_platform_admin()`. El súper admin sigue entrando por la ruta simple (`authenticated` + `supabase-py`), solo que su política le deja ver todos los restaurantes. La interfaz vive dentro del mismo panel en React + Vite, en un área protegida que solo se muestra si el usuario aparece en `platform_admins` — no hace falta una aplicación aparte. Deliberadamente **no** se extiende ese acceso a `reservations`, `customers` ni `messages`: el súper admin gestiona la relación comercial (¿está activo?, ¿qué módulos tiene?), no los datos operativos de los comensales de cada cliente.

**Módulos activables por cliente:** dos tablas nuevas, `features` (el catálogo: menú digital, agente de WhatsApp, reservas, programa de lealtad, analítica...) y `restaurant_features` (qué restaurante tiene cada una encendida). El panel del restaurante las lee para mostrar/ocultar secciones, y el agente las usa para construir dinámicamente la lista de herramientas que le da a Claude en cada conversación — si "reservas" está apagada, la herramienta `crear_reserva` ni se ofrece. Encenderlas o apagarlas es una acción del súper admin, no del dueño del restaurante.

**Roles dentro de un mismo restaurante:** ya existía `restaurant_staff.role` (`owner` / `manager` / `staff`); lo que faltaba era dejar explícito qué distingue a cada uno y, sobre todo, dónde se aplica esa distinción. `owner` puede todo (menú, reservas, invitar/quitar staff) salvo activar módulos; `manager` edita menú y reservas y ve analítica, pero no gestiona usuarios ni facturación; `staff` opera el día a día (agenda, marcar platillos agotados) sin poder editar precios ni gestionar usuarios. RLS solo resuelve "¿este restaurante es tuyo?" — es la misma política para los tres roles. La diferencia de permisos entre roles se resuelve en FastAPI (una dependencia que revisa `restaurant_staff.role` antes de ejecutar la acción), no dentro de la política de RLS: esas reglas de negocio cambian más seguido que el límite de seguridad entre restaurantes, y mezclarlas dentro de RLS las vuelve difíciles de mantener.

Ver `docs/modelo-datos-restaurante.md` para las tablas `platform_admins`/`features`/`restaurant_features` y las políticas completas.

## Auditoría: campos y tabla de eventos

Todas las tablas llevan `created_at`, `created_by`, `modified_at` y `modified_by`, y ninguna aplicación los fija a mano: un trigger de Postgres los escribe siempre en cada insert/update, leyendo `auth.uid()` en la ruta simple y una variable de sesión (`app.current_actor_id`) que FastAPI fija en la ruta pesada — el mismo mecanismo que ya usa para `app.current_restaurant_id`, ahora con una variable más. Cuando actúa el propio sistema (el agente crea una reserva solo, un cron manda un recordatorio), no se deja `created_by` en blanco: se dan de alta dos usuarios de servicio reales en Supabase Auth (uno para el agente, uno para automatizaciones), sin contraseña ni login, solo para tener un uuid estable que la auditoría pueda señalar.

Además se agrega `events`: una tabla append-only (ni siquiera el backend puede editar o borrar una fila ya escrita) que registra el historial completo — un trigger genérico captura cada insert/update/delete de las tablas de negocio con un antes/después en JSON, y el backend puede insertar eventos de negocio explícitos ("se confirmó el pago", "se activó un restaurante") cuando el cambio importa más como concepto que como fila. Dos cosas quedaron marcadas como pendientes de decidir antes de producción: si conviene excluir columnas sensibles (teléfono, referencias de pago) del JSON que se guarda para `customers`/`payments`, y una política de retención/particionado para cuando la tabla crezca con varios restaurantes activos.

Ver `docs/modelo-datos-restaurante.md` para el trigger completo, la definición de `events`, y sus políticas de RLS.

## Edición del menú desde el panel

Cuando el dueño o gerente edita un platillo desde el panel admin —precio, descripción, foto, o lo marca como agotado— la acción llama a un endpoint de FastAPI que valida que el item pertenece a su `restaurant_id` y actualiza la fila en Postgres. Como el menú público en Astro corre en modo servidor (SSR) y no como sitio estático, cada carga de la página vuelve a consultar los datos actuales: no hay ningún paso de reconstrucción de por medio, así que el cambio queda visible desde la siguiente vez que alguien abre o recarga el menú.

**Decisión para el MVP:** se acepta que un comensal que ya tenía el menú abierto no vea un cambio (por ejemplo, un platillo que se agota) hasta que recargue la página. Si más adelante se necesita que la disponibilidad se actualice en vivo sin recargar, la vía más simple es agregar un pequeño componente interactivo ("isla" de Astro) que consulte la disponibilidad cada cierto tiempo, sin necesidad de WebSockets ni infraestructura adicional.

**Fotos del menú:** editar un platillo también implica subir o reemplazar su foto, que no vive en una fila de Postgres sino en almacenamiento de archivos. Para eso se usa Supabase Storage — mismo proveedor que ya aloja la base de datos, sin sumar otro servicio —: FastAPI recibe el archivo desde el panel (`POST /menu/items/{id}/photo`, ver `apps/api/app/routers/menu.py`), lo sube a un bucket público `menu-photos` con el mismo cliente autenticado del usuario (RLS sobre `storage.objects` decide si puede escribir ahí, ver `supabase/migrations/20260823090010_storage.sql`), y guarda solo la URL resultante en `photo_url`. **Implementado de punta a punta:** el menú (`apps/menu`) ya renderizaba `photo_url`; ahora el panel (`apps/admin`) puede subirla.

## Stack recomendado

| Capa | Tecnología | Por qué |
|---|---|---|
| Frontend — panel admin | React + Vite en Render (Static Site) | Herramienta interna, no necesita SEO ni SSR; SPA simple y barata de desplegar |
| Frontend — menú público | Astro (SSR) en Render | Carga rápida en conexiones débiles y buena vista previa al compartir el link por WhatsApp |
| API / lógica de negocio | FastAPI (Python) en Render | Async nativo para webhooks/LLM; Pydantic encaja con los esquemas de tool use; ecosistema Python maduro para IA |
| Base de datos | PostgreSQL (Supabase, usado solo como base de datos) | Relacional; Row-Level Security aísla cada `restaurant_id`; acceso híbrido según la ruta (ver tabla arriba) |
| Autenticación | Supabase Auth (JWT) | FastAPI reenvía el JWT a supabase-py para las rutas simples, y lo verifica igualmente para las rutas pesadas |
| Almacenamiento de fotos | Supabase Storage | Mismo proveedor que la base de datos; FastAPI sube el archivo y guarda la URL en la tabla del platillo |
| Agente conversacional | Claude (Anthropic API), tool use | Un mismo agente resuelve chatbot informativo y flujo de reservas |
| Canal WhatsApp | WhatsApp Cloud API (Meta) o Twilio | Cloud API directa reduce costo por mensaje; Twilio simplifica la integración inicial |
| Pagos | Stripe / Mercado Pago | Según el país del primer restaurante |
| Tareas programadas | Render Cron Jobs | Recordatorios y mantenimiento en el mismo proveedor que aloja frontend y backend |

## El detalle clave para pasar de MVP a SaaS fácilmente

Cada tabla (menú, reservas, clientes, conversaciones) lleva desde el primer día una columna `restaurant_id`, aunque solo exista un restaurante en la base de datos. Con Row-Level Security en Postgres, esa columna se convierte en la regla de acceso a nivel de base de datos, no solo de lógica de aplicación. Agregar el segundo cliente pasa a ser un alta de datos, no una migración de esquema.

## Fases de construcción

1. **MVP — un restaurante:** menú digital (Astro) por QR — **implementado** en `apps/menu` —, agente de WhatsApp (info + reservas) sobre FastAPI — **esqueleto implementado** en `apps/api`, falta la lógica del agente —, base de datos ya modelada con `restaurant_id` y campos de auditoría — **implementada y verificada** —, edición básica de menú y fotos desde el panel (recarga manual para ver cambios de disponibilidad) — **implementado** (MVP en `apps/admin`: login + CRUD de menú).
2. **Panel admin y operación:** vista de reservas, permisos por rol (`owner`/`manager`/`staff`), área de súper admin, analítica básica, pagos y recordatorios automáticos.
3. **Apertura a multi-tenant:** alta de nuevos restaurantes desde el panel de súper admin, activación de módulos por cliente, dominios/subdominios por cliente, facturación por suscripción, retención/particionado de `events`.
