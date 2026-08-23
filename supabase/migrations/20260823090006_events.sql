-- Log de auditoría append-only. No lleva created_by/modified_at/modified_by
-- como el resto de las tablas porque ES el log — su propio actor_id/created_at
-- cumplen ese rol, y nunca se actualiza una fila ya escrita (ver el revoke
-- de update/delete en 0010_grants.sql).
create table events (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid references restaurants (id) on delete set null, -- null = evento de plataforma
  actor_id uuid not null references auth.users (id),
  actor_type text not null check (actor_type in ('staff', 'platform_admin', 'agent', 'system')),
  event_type text not null,        -- 'row.insert' / 'row.update' / 'row.delete' automáticos, o de negocio explícitos
  entity_table text,
  entity_id uuid,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- Trigger genérico: captura cada insert/update/delete de las tablas de
-- negocio a las que se conecte, con un antes/después en JSON. Así ningún
-- cambio se escapa aunque el código de la aplicación se olvide de loguearlo
-- explícitamente.
create or replace function log_event()
returns trigger
language plpgsql
-- security definer: mismo motivo que set_audit_fields() en 0005_audit_trigger.sql
-- -- corre con los privilegios del dueño (postgres, con usage sobre auth) para
-- que auth.uid() no falle con "permission denied for schema auth" cuando el
-- trigger se dispara bajo un rol propio como app_agent.
security definer
set search_path = public
as $$
declare
  actor uuid := coalesce(auth.uid(), nullif(current_setting('app.current_actor_id', true), '')::uuid);
  actor_kind text := coalesce(nullif(current_setting('app.current_actor_type', true), ''), 'staff');
  row_json jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  -- Extraído vía jsonb (no como campo directo old.restaurant_id/new.restaurant_id):
  -- `restaurants` no tiene columna restaurant_id (ES el inquilino), así que un
  -- acceso directo al campo fallaría en tiempo de compilación del trigger para
  -- esa tabla. ->> devuelve null sin error cuando la columna no existe.
  rid uuid := coalesce(
    nullif(row_json ->> 'restaurant_id', '')::uuid,
    case when tg_table_name = 'restaurants' then nullif(row_json ->> 'id', '')::uuid end,
    nullif(current_setting('app.current_restaurant_id', true), '')::uuid
  );
begin
  insert into events (restaurant_id, actor_id, actor_type, event_type, entity_table, entity_id, payload)
  values (
    rid,
    actor,
    actor_kind,
    'row.' || lower(tg_op),
    tg_table_name,
    -- vía jsonb, no old.id/new.id directo: restaurant_features no tiene columna `id`
    -- (su llave primaria es compuesta) y el acceso directo fallaría al compilar
    -- el trigger para esa tabla.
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

do $$
declare
  t text;
begin
  foreach t in array array[
    'restaurants', 'restaurant_staff', 'menu_categories', 'menu_items',
    'restaurant_tables', 'customers', 'reservations', 'conversations',
    'messages', 'reviews', 'payments', 'restaurant_features'
    -- NOTA: to_jsonb(new/old) guarda la fila completa. Antes de producción,
    -- decidir si customers/payments necesitan una versión que excluya
    -- columnas sensibles (teléfono, referencia de pago) del payload.
  ]
  loop
    execute format(
      'create trigger trg_log_%1$s after insert or update or delete on %1$s for each row execute function log_event()',
      t
    );
  end loop;
end
$$;
