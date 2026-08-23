-- Funciones auxiliares para las políticas de RLS. Ambas son `security definer`
-- para evitar que una tabla que se auto-referencia (restaurant_staff,
-- platform_admins) entre en recursión al evaluarse a sí misma dentro de su
-- propia política.

create or replace function get_my_restaurant_ids()
returns setof uuid
language sql
security definer
stable
as $$
  select restaurant_id from restaurant_staff where user_id = auth.uid()
$$;

create or replace function is_platform_admin()
returns boolean
language sql
security definer
stable
as $$
  select exists (select 1 from platform_admins where user_id = auth.uid())
$$;
