-- Row-Level Security para todas las tablas. Ver claude/modelo-datos-restaurante.md
-- (proyecto "Restaurante") para la explicación completa de las tres rutas
-- (authenticated / anon / app_agent) y por qué cada tabla tiene la combinación
-- de políticas que tiene.

-- ---------------------------------------------------------------- restaurants
alter table restaurants enable row level security;

create policy public_read_active_restaurants on restaurants
  for select to anon
  using (is_active = true);

create policy staff_manage_own_restaurant on restaurants
  for all to authenticated
  using (id in (select get_my_restaurant_ids()) or is_platform_admin())
  with check (id in (select get_my_restaurant_ids()) or is_platform_admin());

create policy agent_read_own_restaurant on restaurants
  for select to app_agent
  using (id = current_setting('app.current_restaurant_id', true)::uuid);

-- ----------------------------------------------------------- restaurant_staff
alter table restaurant_staff enable row level security;

create policy staff_view_own_team on restaurant_staff
  for select to authenticated
  using (restaurant_id in (select get_my_restaurant_ids()) or is_platform_admin());

create policy platform_admin_manage_staff on restaurant_staff
  for insert to authenticated with check (is_platform_admin());
create policy platform_admin_update_staff on restaurant_staff
  for update to authenticated using (is_platform_admin()) with check (is_platform_admin());
create policy platform_admin_delete_staff on restaurant_staff
  for delete to authenticated using (is_platform_admin());

-- ----------------------------------------------------------- menu_categories
alter table menu_categories enable row level security;

create policy staff_manage_menu_categories on menu_categories
  for all to authenticated
  using (restaurant_id in (select get_my_restaurant_ids()))
  with check (restaurant_id in (select get_my_restaurant_ids()));

create policy public_read_menu_categories on menu_categories
  for select to anon
  using (restaurant_id in (select id from restaurants where is_active = true));

create policy agent_scoped_menu_categories on menu_categories
  for all to app_agent
  using (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid)
  with check (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid);

-- ---------------------------------------------------------------- menu_items
alter table menu_items enable row level security;

create policy staff_manage_menu_items on menu_items
  for all to authenticated
  using (restaurant_id in (select get_my_restaurant_ids()))
  with check (restaurant_id in (select get_my_restaurant_ids()));

create policy public_read_menu_items on menu_items
  for select to anon
  using (is_available = true);

create policy agent_scoped_menu_items on menu_items
  for all to app_agent
  using (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid)
  with check (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid);

-- ----------------------------------------------------------- restaurant_tables
alter table restaurant_tables enable row level security;

create policy staff_manage_restaurant_tables on restaurant_tables
  for all to authenticated
  using (restaurant_id in (select get_my_restaurant_ids()))
  with check (restaurant_id in (select get_my_restaurant_ids()));

create policy agent_scoped_restaurant_tables on restaurant_tables
  for all to app_agent
  using (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid)
  with check (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid);

-- --------------------------------------------------------------- customers
alter table customers enable row level security;

create policy staff_manage_customers on customers
  for all to authenticated
  using (restaurant_id in (select get_my_restaurant_ids()))
  with check (restaurant_id in (select get_my_restaurant_ids()));

create policy agent_scoped_customers on customers
  for all to app_agent
  using (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid)
  with check (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid);

-- ------------------------------------------------------------- reservations
alter table reservations enable row level security;

create policy staff_manage_reservations on reservations
  for all to authenticated
  using (restaurant_id in (select get_my_restaurant_ids()))
  with check (restaurant_id in (select get_my_restaurant_ids()));

create policy agent_scoped_reservations on reservations
  for all to app_agent
  using (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid)
  with check (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid);

-- ------------------------------------------------------------ conversations
alter table conversations enable row level security;

create policy staff_manage_conversations on conversations
  for all to authenticated
  using (restaurant_id in (select get_my_restaurant_ids()))
  with check (restaurant_id in (select get_my_restaurant_ids()));

create policy agent_scoped_conversations on conversations
  for all to app_agent
  using (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid)
  with check (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid);

-- ----------------------------------------------------------------- messages
alter table messages enable row level security;

create policy staff_manage_messages on messages
  for all to authenticated
  using (restaurant_id in (select get_my_restaurant_ids()))
  with check (restaurant_id in (select get_my_restaurant_ids()));

create policy agent_scoped_messages on messages
  for all to app_agent
  using (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid)
  with check (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid);

-- ------------------------------------------------------------------ reviews
alter table reviews enable row level security;

create policy staff_manage_reviews on reviews
  for all to authenticated
  using (restaurant_id in (select get_my_restaurant_ids()))
  with check (restaurant_id in (select get_my_restaurant_ids()));

create policy public_read_reviews on reviews
  for select to anon
  using (restaurant_id in (select id from restaurants where is_active = true));

create policy agent_scoped_reviews on reviews
  for all to app_agent
  using (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid)
  with check (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid);

-- ----------------------------------------------------------------- payments
alter table payments enable row level security;

create policy staff_manage_payments on payments
  for all to authenticated
  using (restaurant_id in (select get_my_restaurant_ids()))
  with check (restaurant_id in (select get_my_restaurant_ids()));

create policy agent_scoped_payments on payments
  for all to app_agent
  using (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid)
  with check (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid);

-- ------------------------------------------------------------- platform_admins
alter table platform_admins enable row level security;

create policy platform_admin_view_admins on platform_admins
  for select to authenticated
  using (is_platform_admin());

-- ------------------------------------------------------------------ features
alter table features enable row level security;

create policy authenticated_read_features_catalog on features
  for select to authenticated
  using (true);

create policy platform_admin_manage_features_catalog on features
  for all to authenticated
  using (is_platform_admin())
  with check (is_platform_admin());

-- ---------------------------------------------------------- restaurant_features
alter table restaurant_features enable row level security;

create policy staff_read_own_features on restaurant_features
  for select to authenticated
  using (restaurant_id in (select get_my_restaurant_ids()));

create policy platform_admin_manage_features on restaurant_features
  for insert to authenticated with check (is_platform_admin());
create policy platform_admin_update_features on restaurant_features
  for update to authenticated using (is_platform_admin()) with check (is_platform_admin());
create policy platform_admin_delete_features on restaurant_features
  for delete to authenticated using (is_platform_admin());

create policy agent_read_own_features on restaurant_features
  for select to app_agent
  using (restaurant_id = current_setting('app.current_restaurant_id', true)::uuid);

-- -------------------------------------------------------------------- events
alter table events enable row level security;

create policy staff_read_own_events on events
  for select to authenticated
  using (restaurant_id in (select get_my_restaurant_ids()) or is_platform_admin());

create policy agent_write_events on events
  for insert to app_agent
  with check (true);

-- El trigger genérico corre también sobre las escrituras que hace `authenticated`
-- (panel admin), no solo las de app_agent — sin esta política, cualquier
-- insert/update del staff fallaría al intentar loguearse a sí mismo.
create policy staff_write_events on events
  for insert to authenticated
  with check (true);
