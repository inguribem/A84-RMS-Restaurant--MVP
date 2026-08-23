-- RLS solo restringe FILAS; sin el GRANT de tabla correspondiente, el rol ni
-- siquiera puede intentar la operación. Estos son los permisos de tabla que
-- hacen falta para que las políticas de 0009 tengan algo sobre lo qué aplicar.

grant select on
  restaurants, menu_categories, menu_items, reviews
to anon;

grant select, insert, update, delete on
  restaurants, restaurant_staff, menu_categories, menu_items, restaurant_tables,
  customers, reservations, conversations, messages, reviews, payments,
  platform_admins, features, restaurant_features
to authenticated;

-- select + insert (para que el trigger de log_event pueda registrar las propias
-- escrituras del staff); update/delete se revocan más abajo para todos.
grant select, insert on events to authenticated;

grant select, insert, update, delete on
  restaurants, restaurant_staff, menu_categories, menu_items, restaurant_tables,
  customers, reservations, conversations, messages, reviews, payments,
  platform_admins, features, restaurant_features
to app_agent;

-- events es append-only incluso para el backend: solo puede insertar.
grant select, insert on events to app_agent;
revoke update, delete on events from app_agent, authenticated;
