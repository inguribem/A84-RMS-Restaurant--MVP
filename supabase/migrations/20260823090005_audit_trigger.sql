-- Trigger de auditoría: nadie en la aplicación fija created_at/created_by/
-- modified_at/modified_by a mano — esta función lo hace siempre, en cada
-- insert/update, sobre cualquier tabla a la que se le conecte.
--
-- Resuelve "quién" con dos fuentes, en este orden:
--   1) auth.uid() — funciona en la ruta simple (authenticated/anon vía
--      supabase-py), que sí trae JWT.
--   2) app.current_actor_id — variable de sesión que FastAPI fija a mano en
--      la ruta pesada (rol app_agent, sin JWT), igual que ya fija
--      app.current_restaurant_id para el aislamiento por tenant.
create or replace function set_audit_fields()
returns trigger
language plpgsql
-- security definer: corre con los privilegios del dueño (postgres), que sí
-- tiene usage sobre el esquema auth. Sin esto, roles propios como app_agent
-- (que no reciben ese usage porque el rol que corre las migraciones no tiene
-- grant option sobre el esquema auth, propiedad de supabase_auth_admin) se
-- topan con "permission denied for schema auth" al llamar auth.uid() desde
-- este trigger, aunque nunca lean/escriban auth.* directamente.
security definer
set search_path = public
as $$
declare
  actor_id uuid := coalesce(auth.uid(), nullif(current_setting('app.current_actor_id', true), '')::uuid);
begin
  if actor_id is null then
    raise exception 'No se pudo determinar el actor (auth.uid() y app.current_actor_id vinieron vacíos) — toda escritura debe identificar quién la hizo';
  end if;

  -- clock_timestamp(), no now(): now()/transaction_timestamp() queda congelado
  -- al inicio de la transacción, así que un insert y un update dentro de la
  -- MISMA transacción mostrarían el mismo instante. clock_timestamp() sí
  -- avanza dentro de una transacción larga, que es lo que realmente se
  -- espera de una columna de auditoría.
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

do $$
declare
  t text;
begin
  foreach t in array array[
    'restaurants', 'restaurant_staff', 'menu_categories', 'menu_items',
    'restaurant_tables', 'customers', 'reservations', 'conversations',
    'messages', 'reviews', 'payments',
    'platform_admins', 'features', 'restaurant_features'
  ]
  loop
    execute format(
      'create trigger trg_audit_%1$s before insert or update on %1$s for each row execute function set_audit_fields()',
      t
    );
  end loop;
end
$$;
