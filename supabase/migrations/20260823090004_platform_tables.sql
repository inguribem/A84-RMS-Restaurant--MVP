-- Tablas de plataforma: no pertenecen a un restaurante, existen para que el
-- equipo que opera "Cocina Digital" (no el restaurante-cliente) administre
-- cuentas y módulos.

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
