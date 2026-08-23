-- Roles de Postgres que usan las políticas de RLS.
-- anon / authenticated: los mismos nombres que usa Supabase/PostgREST — no
--   inician sesión directo, se llega a ellos vía `set role` (PostgREST lo hace
--   solo tras validar el JWT).
-- app_agent: rol propio para la conexión directa de FastAPI (SQLAlchemy).
--   Deliberadamente NO es el `service_role` de Supabase: ese rol tiene
--   BYPASSRLS y las políticas de abajo nunca se aplicarían.
do $$
begin
  if not exists (select from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;

  if not exists (select from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;

  if not exists (select from pg_roles where rolname = 'app_agent') then
    create role app_agent noinherit login password 'dev_only_password_change_me';
  end if;
end
$$;

grant usage on schema public to anon, authenticated, app_agent;
grant usage on schema auth to anon, authenticated, app_agent;
