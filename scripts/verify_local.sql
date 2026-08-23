-- Verificación end-to-end contra el Supabase local real (Docker Desktop).
--
-- OJO: a diferencia del sandbox donde se prototipó esto (que reproducía
-- auth.uid() a mano), aquí usamos el auth.uid() REAL de Supabase, que en las
-- versiones actuales lee un solo GUC en formato JSON:
--   auth.uid() = nullif(current_setting('request.jwt.claims', true)::json->>'sub','')::uuid
-- Si tu versión difiere, revisa con `\sf auth.uid()` en psql y ajusta el
-- `set local request.jwt.claims = ...` de abajo al formato que corresponda.
--
-- Corre esto con:
--   psql "$SUPABASE_DB_URL" -f scripts/verify_local.sql
-- (SUPABASE_DB_URL sale de `supabase status`, típicamente
--  postgresql://postgres:postgres@localhost:54322/postgres)
--
-- Los ids de abajo son los que siembra scripts/seed_local.py -- si tu
-- instancia los generó distinto, reemplázalos por los que imprimió el script.

\echo '=== TEST A: staff de La Fonda solo ve el menú de La Fonda ==='
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"55e5679e-c99e-4305-89ec-05b82b34a003","role":"authenticated"}';
select count(*) as deberia_ser_3 from menu_items;
rollback;

\echo '=== TEST B: anon solo ve platillos disponibles ==='
begin;
set local role anon;
select restaurant_id, name, is_available from menu_items order by name;
rollback;

\echo '=== TEST C: el super admin ve los dos restaurantes ==='
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"fafbe1b9-2b96-4254-8a54-334a8d5c071b","role":"authenticated"}';
select count(*) as deberia_ser_2 from restaurants;
rollback;

\echo '=== TEST D: columnas de auditoría (created_at/created_by no cambian en update) ==='
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"07c70d04-8b45-487c-8847-d43c722778d9","role":"authenticated"}';
insert into menu_items (restaurant_id, name, price)
  values ('11111111-1111-1111-1111-111111111111', 'Agua de horchata', 35.00);
select pg_sleep(1);
update menu_items set price = 40.00 where name = 'Agua de horchata';
select name, created_at, modified_at, (created_at = modified_at) as sigue_igual
  from menu_items where name = 'Agua de horchata';
commit;

\echo '=== TEST E: la tabla events capturó todo lo anterior ==='
select event_type, entity_table, actor_type, created_at
  from events order by created_at desc limit 10;
