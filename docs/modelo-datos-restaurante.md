# Modelo de datos — "Cocina Digital"

_Actualizado el 2026-08-23. Complementa `docs/arquitectura-sistema-restaurante.md`. Resumen visual en el artefacto: https://claude.ai/code/artifact/696bb3c2-0d03-4a24-950d-28819b531816_

## Implementación verificada, no solo diseño

Este esquema ya se implementó y se corrió de verdad (migraciones SQL + datos de prueba + 10 pruebas end-to-end) contra un Postgres local, no solo se diseñó en papel. Dos correcciones salieron de esa prueba y ya están reflejadas en el SQL de `supabase/migrations/`:

1. **`clock_timestamp()` en vez de `now()`** en el trigger de auditoría: `now()` queda congelado al inicio de la transacción, así que un insert seguido de un update *dentro de la misma transacción* mostraba `modified_at` idéntico a `created_at`. `clock_timestamp()` sí avanza.
2. **`authenticated` necesita permiso de escritura sobre `events`, no solo `app_agent`.** El trigger genérico se dispara también cuando el panel admin edita algo — sin un `grant insert` y una política de RLS para `authenticated`, esa escritura fallaba con "permission denied for table events".

El SQL real vive en `supabase/migrations/` (9 archivos, orden por timestamp). Los detalles de cómo correrlo están en el README de la raíz del repo.

## Corrección importante (de una conversación anterior)

En Supabase, el rol `service_role` tiene el atributo `BYPASSRLS`: si FastAPI se conectara literalmente como `service_role`, las políticas de Row-Level Security no se aplicarían nunca. Por eso el rol que usa FastAPI para su conexión directa (SQLAlchemy) se llama **`app_agent`**: un rol propio, sin `BYPASSRLS`, para que RLS siga aplicando incluso en esa ruta.

## Auditoría: quién hizo qué, y cuándo

Todas las tablas llevan cuatro columnas de auditoría: `created_at`, `created_by`, `modified_at`, `modified_by`. La regla de diseño es que **ninguna aplicación las fija a mano** — un trigger de Postgres las escribe siempre, así que no hay forma de olvidarlas ni de falsificarlas desde el código.

```sql
create or replace function set_audit_fields()
returns trigger
language plpgsql
as $$
declare
  actor_id uuid := coalesce(auth.uid(), nullif(current_setting('app.current_actor_id', true), '')::uuid);
begin
  if actor_id is null then
    raise exception 'No se pudo determinar el actor (auth.uid() y app.current_actor_id vinieron vacíos) — toda escritura debe identificar quién la hizo';
  end if;

  -- clock_timestamp(), no now(): ver "Implementación verificada" arriba.
  if tg_op = 'INSERT' then
    new.created_at := clock_timestamp();
    new.created_by := actor_id;
    new.modified_at := clock_timestamp();
    new.modified_by := actor_id;
  elsif tg_op = 'UPDATE' then
    new.created_at := old.created_at;   -- inmutable, nunca se reescribe
    new.created_by := old.created_by;   -- inmutable, nunca se reescribe
    new.modified_at := clock_timestamp();
    new.modified_by := actor_id;
  end if;
  return new;
end;
$$;
```

`auth.uid()` resuelve solo el caso de la ruta simple (`authenticated`, cuando `supabase-py` reenvía el JWT). La ruta pesada (`app_agent`) no tiene JWT, así que FastAPI tiene que fijar explícitamente quién actúa — igual que ya fija `app.current_restaurant_id` para el aislamiento. Ahora fija **dos** variables de sesión al abrir cada transacción, no una:

```python
async with engine.begin() as conn:
    await conn.execute(text("SET LOCAL app.current_restaurant_id = :rid"), {"rid": str(restaurant_id)})
    await conn.execute(text("SET LOCAL app.current_actor_id = :aid"), {"aid": str(actor_id)})
    # actor_id es el uuid del staff que disparó la acción, o el de una cuenta de servicio si fue 100% automático
```

Si ninguna de las dos fuentes resuelve un actor, el trigger **rechaza el insert** con un mensaje claro (verificado: no se puede colar un dato sin dueño).

**El problema del actor "sin usuario":** cuando el agente crea una reserva por su cuenta, o un cron manda un recordatorio, no hay ningún humano detrás de `auth.uid()`. En vez de dejar `created_by` en `null`, se crean dos usuarios de servicio reales en `auth.users` — por ejemplo `agente@sistema.interno` y `automatizaciones@sistema.interno`, dados de alta una sola vez vía el Admin API de Supabase, sin contraseña ni capacidad de iniciar sesión, solo para tener un uuid estable. Sus ids se guardan como variables de entorno de FastAPI y son el valor que se manda en `app.current_actor_id` cuando quien actúa es el propio sistema.

Este mismo trigger se conecta a cada tabla:

```sql
create trigger trg_audit_restaurants before insert or update on restaurants for each row execute function set_audit_fields();
create trigger trg_audit_menu_items before insert or update on menu_items for each row execute function set_audit_fields();
-- ... una por tabla (restaurant_staff, menu_categories, restaurant_tables, customers, reservations,
--     conversations, messages, reviews, payments, platform_admins, features, restaurant_features)
```

## Tabla de eventos (log de auditoría, append-only)

Los cuatro campos de arriba dicen quién tocó el estado *actual* de una fila. No dicen qué pasó exactamente, ni conservan el historial cuando algo cambia varias veces. Para eso se agrega `events`: una tabla de solo-inserción que registra cada cambio, con quién lo hizo y qué cambió.

```sql
create table events (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid references restaurants (id) on delete set null,  -- null para eventos de plataforma
  actor_id uuid not null references auth.users (id),
  actor_type text not null check (actor_type in ('staff', 'platform_admin', 'agent', 'system')),
  event_type text not null,        -- 'row.insert' / 'row.update' / 'row.delete' automáticos, o nombres de negocio explícitos
  entity_table text,
  entity_id uuid,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);

alter table events enable row level security;

-- append-only de verdad: ni el propio backend puede editar o borrar un evento ya escrito
revoke update, delete on events from app_agent, authenticated;

create policy staff_read_own_events on events
  for select to authenticated
  using (restaurant_id in (select get_my_restaurant_ids()) or is_platform_admin());

create policy agent_write_events on events
  for insert to app_agent
  with check (true);

-- El trigger genérico de abajo corre también sobre las escrituras de `authenticated`
-- (panel admin), no solo las de app_agent — sin esta política, el staff no podría
-- ni editar su propio menú, porque el trigger fallaría al intentar loguearlo.
create policy staff_write_events on events
  for insert to authenticated
  with check (true);
```

**Captura automática vía trigger genérico**, para que ningún cambio se escape aunque el código de la aplicación se olvide de registrarlo a mano:

```sql
create or replace function log_event()
returns trigger
language plpgsql
as $$
declare
  actor uuid := coalesce(auth.uid(), nullif(current_setting('app.current_actor_id', true), '')::uuid);
  actor_kind text := coalesce(nullif(current_setting('app.current_actor_type', true), ''), 'staff');
  row_json jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  -- Extraído vía jsonb, no como campo directo old.restaurant_id/new.id: `restaurants`
  -- no tiene columna restaurant_id (ES el inquilino) y `restaurant_features` no
  -- tiene columna `id` (su llave primaria es compuesta) — un acceso directo al
  -- campo falla en tiempo de compilación del trigger para esas tablas.
  rid uuid := coalesce(
    nullif(row_json ->> 'restaurant_id', '')::uuid,
    case when tg_table_name = 'restaurants' then nullif(row_json ->> 'id', '')::uuid end,
    nullif(current_setting('app.current_restaurant_id', true), '')::uuid
  );
begin
  insert into events (restaurant_id, actor_id, actor_type, event_type, entity_table, entity_id, payload)
  values (
    rid, actor, actor_kind, 'row.' || lower(tg_op), tg_table_name,
    nullif(row_json ->> 'id', '')::uuid,
    case tg_op
      when 'UPDATE' then jsonb_build_object('before', to_jsonb(old), 'after', to_jsonb(new))
      when 'INSERT' then jsonb_build_object('after', to_jsonb(new))
      when 'DELETE' then jsonb_build_object('before', to_jsonb(old))
    end
  );
  return coalesce(new, old);
end;
$$;

create trigger trg_log_menu_items after insert or update or delete on menu_items for each row execute function log_event();
-- ... una por tabla que se quiera auditar a nivel de fila
```

Sobre esto, dos cosas que vale la pena decidir ahora y no cuando ya sea un problema:

**Datos sensibles en el payload.** `to_jsonb(old/new)` guarda la fila completa — para `customers` o `payments`, eso significa teléfono, o referencias de pago, dentro del log de auditoría. Antes de activar el trigger genérico en esas dos tablas conviene decidir si se excluyen columnas específicas del `payload` o si se acepta el riesgo porque el acceso a `events` ya está protegido por las mismas políticas de RLS que protegen la tabla original.

**Crecimiento de la tabla.** Un log que registra cada insert/update/delete de un sistema con varios restaurantes activos crece rápido — no es un problema para el MVP con un solo restaurante, pero al llegar a SaaS multi-tenant conviene planear particionado por mes o una política de retención/archivado.

**Eventos de negocio explícitos**, además de los automáticos por fila: cuando algo importa más como concepto que como cambio de fila (el agente escaló una conversación a un humano, se confirmó un pago, se dio de alta un restaurante nuevo), FastAPI inserta directamente en `events` con un `event_type` de negocio (`'reservation.confirmed_by_agent'`, `'restaurant.activated'`) en vez de depender del genérico `'row.update'`.

## Tablas del negocio (por restaurante)

Todas, salvo `restaurants` (que es el propio inquilino), llevan `restaurant_id` como llave foránea, RLS habilitado, y las cuatro columnas de auditoría (con su trigger) descritas arriba.

```sql
create table restaurants (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  timezone text not null default 'America/Mexico_City',
  currency text not null default 'MXN',
  address text,
  phone text,
  whatsapp_number text,
  opening_hours jsonb not null default '{}',
  logo_url text,
  cover_image_url text,
  deposit_min_party_size int,
  deposit_amount numeric(10,2),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users (id),
  modified_at timestamptz not null default now(),
  modified_by uuid not null references auth.users (id)
);

create table restaurant_staff (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  role text not null check (role in ('owner', 'manager', 'staff')),
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users (id),
  modified_at timestamptz not null default now(),
  modified_by uuid not null references auth.users (id),
  unique (user_id, restaurant_id)
);

create table menu_categories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  name text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users (id),
  modified_at timestamptz not null default now(),
  modified_by uuid not null references auth.users (id)
);

create table menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  category_id uuid references menu_categories (id) on delete set null,
  name text not null,
  description text,
  price numeric(10,2) not null,
  photo_url text,
  is_available boolean not null default true,
  allergens jsonb not null default '[]',
  dietary_tags jsonb not null default '[]',
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users (id),
  modified_at timestamptz not null default now(),
  modified_by uuid not null references auth.users (id)
);

create table restaurant_tables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  label text not null,
  capacity int not null,
  zone text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users (id),
  modified_at timestamptz not null default now(),
  modified_by uuid not null references auth.users (id)
);

create table customers (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  phone_number text not null,
  name text,
  email text,
  preferences jsonb not null default '{}',
  marketing_opt_in boolean not null default false,
  visit_count int not null default 0,
  first_seen_at timestamptz not null default now(),  -- dato de negocio, no de auditoría
  last_visit_at timestamptz,                          -- dato de negocio, no de auditoría
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users (id),
  modified_at timestamptz not null default now(),
  modified_by uuid not null references auth.users (id),
  unique (restaurant_id, phone_number)
);

create table reservations (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  customer_id uuid not null references customers (id) on delete cascade,
  table_id uuid references restaurant_tables (id) on delete set null,
  party_size int not null,
  reservation_time timestamptz not null,
  duration_minutes int not null default 90,
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'seated', 'completed', 'cancelled', 'no_show')),
  deposit_required boolean not null default false,
  deposit_status text not null default 'none'
    check (deposit_status in ('none', 'pending', 'paid')),
  source text not null default 'whatsapp'
    check (source in ('whatsapp', 'web', 'phone', 'walk_in')),
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users (id),
  modified_at timestamptz not null default now(),
  modified_by uuid not null references auth.users (id)
);

create table conversations (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  customer_id uuid references customers (id) on delete set null,
  channel text not null default 'whatsapp' check (channel in ('whatsapp', 'web')),
  status text not null default 'open' check (status in ('open', 'needs_human', 'closed')),
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users (id),
  modified_at timestamptz not null default now(),
  modified_by uuid not null references auth.users (id)
);

create table messages (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade, -- denormalizado, ver nota más abajo
  conversation_id uuid not null references conversations (id) on delete cascade,
  sender text not null check (sender in ('customer', 'agent', 'staff')),
  content text not null,
  tool_calls jsonb,
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users (id),
  modified_at timestamptz not null default now(),  -- en la práctica == created_at: un mensaje no se edita
  modified_by uuid not null references auth.users (id)
);

create table reviews (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  customer_id uuid references customers (id) on delete set null,
  reservation_id uuid references reservations (id) on delete set null,
  rating int not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users (id),
  modified_at timestamptz not null default now(),
  modified_by uuid not null references auth.users (id)
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  reservation_id uuid references reservations (id) on delete set null,
  customer_id uuid not null references customers (id) on delete cascade,
  amount numeric(10,2) not null,
  currency text not null,
  provider text not null check (provider in ('stripe', 'mercado_pago')),
  provider_reference text,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'refunded')),
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users (id),
  modified_at timestamptz not null default now(),
  modified_by uuid not null references auth.users (id)
);
```

**Por qué `messages` duplica `restaurant_id`:** aunque se puede derivar con un join a `conversations`, guardarlo directo permite que su política de RLS compare una columna en vez de cruzar tablas en cada consulta.

**Por qué `customers` está scopeado por restaurante y no es global:** simplifica el aislamiento y evita compartir historial de un cliente entre restaurantes-cliente distintos sin su consentimiento explícito.

## Tablas de plataforma (administración y módulos)

```sql
create table platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users (id),
  modified_at timestamptz not null default now(),
  modified_by uuid not null references auth.users (id)
);

create table features (
  key text primary key,          -- 'menu_digital', 'whatsapp_agent', 'reservas', 'programa_lealtad', 'analitica', ...
  name text not null,
  description text,
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users (id),
  modified_at timestamptz not null default now(),
  modified_by uuid not null references auth.users (id)
);

create table restaurant_features (
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  feature_key text not null references features (key) on delete cascade,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users (id),
  modified_at timestamptz not null default now(),
  modified_by uuid not null references auth.users (id),
  primary key (restaurant_id, feature_key)
);
```

## Función auxiliar para evitar recursión en RLS

```sql
create or replace function get_my_restaurant_ids()
returns setof uuid
language sql security definer stable
as $$
  select restaurant_id from restaurant_staff where user_id = auth.uid()
$$;

create or replace function is_platform_admin()
returns boolean
language sql security definer stable
as $$
  select exists (select 1 from platform_admins where user_id = auth.uid())
$$;
```

## El rol `app_agent` para la conexión directa de FastAPI

```sql
create role app_agent noinherit login password 'usar-un-secreto-real-aqui';
grant usage on schema public to app_agent;
grant select, insert, update, delete on all tables in schema public to app_agent;
revoke update, delete on events from app_agent;  -- events es append-only incluso para el backend
```

## Políticas de RLS — ejemplos representativos

**`restaurants`:**

```sql
alter table restaurants enable row level security;

create policy public_read_active_restaurants on restaurants
  for select to anon using (is_active = true);

create policy staff_manage_own_restaurant on restaurants
  for all to authenticated
  using (id in (select get_my_restaurant_ids()) or is_platform_admin())
  with check (id in (select get_my_restaurant_ids()) or is_platform_admin());

create policy agent_read_own_restaurant on restaurants
  for select to app_agent
  using (id = current_setting('app.current_restaurant_id', true)::uuid);
```

**`menu_items`:**

```sql
alter table menu_items enable row level security;

create policy staff_manage_menu_items on menu_items
  for all to authenticated
  using (restaurant_id in (select get_my_restaurant_ids()))
  with check (restaurant_id in (select get_my_restaurant_ids()));

create policy public_read_menu_items on menu_items
  for select to anon using (is_available = true);

create policy agent_scoped_menu_items on menu_items
  for all to app_agent
  using (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid)
  with check (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid);
```

**`reservations`** (sin política para `anon` ni para plataforma):

```sql
alter table reservations enable row level security;

create policy staff_manage_reservations on reservations
  for all to authenticated
  using (restaurant_id in (select get_my_restaurant_ids()))
  with check (restaurant_id in (select get_my_restaurant_ids()));

create policy agent_scoped_reservations on reservations
  for all to app_agent
  using (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid)
  with check (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid);
```

El resto de las tablas de negocio siguen el mismo patrón. `restaurant_staff` y `restaurant_features` usan `get_my_restaurant_ids() or is_platform_admin()`, igual que `restaurants`.

## Roles dentro de un mismo restaurante

| Rol | Puede | No puede |
|---|---|---|
| `owner` | Todo lo del restaurante: menú, reservas, invitar o quitar staff | Activar/desactivar módulos — eso lo decide la plataforma |
| `manager` | Editar menú, gestionar reservas, ver analítica | Gestionar otros usuarios ni ver facturación |
| `staff` | Operación diaria: ver agenda, marcar reservas, marcar platillos agotados | Editar precios, eliminar platillos, gestionar usuarios |

**Decisión de diseño:** RLS resuelve "¿este restaurante es tuyo?" — misma política para los tres roles. La diferencia entre lo que puede hacer un `owner` y un `staff` se resuelve en FastAPI (una dependencia que revisa `restaurant_staff.role`), no en la política de RLS.

## Qué queda verificado con las 10 pruebas end-to-end

Aislamiento por restaurante (menú, clientes, reservas); `anon` solo ve platillos disponibles; el súper admin ve los dos restaurantes de prueba; los campos de auditoría se llenan solos y `created_at`/`created_by` no cambian en un update; la ruta `app_agent` funciona con las dos variables de sesión y queda correctamente scopeada; sin actor identificable el insert se rechaza; `events` capturó automáticamente cada cambio; `events` es append-only incluso para `app_agent`.
