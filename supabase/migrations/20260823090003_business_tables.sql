-- Tablas del negocio. Todas, salvo `restaurants` (el propio inquilino), llevan
-- restaurant_id como llave foránea. Todas, sin excepción, llevan las cuatro
-- columnas de auditoría (created_at/created_by/modified_at/modified_by) —
-- un trigger las llena en 0006_audit_trigger.sql, la aplicación nunca las toca.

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
  first_seen_at timestamptz not null default now(),
  last_visit_at timestamptz,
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
  restaurant_id uuid not null references restaurants (id) on delete cascade, -- denormalizado a propósito (ver README)
  conversation_id uuid not null references conversations (id) on delete cascade,
  sender text not null check (sender in ('customer', 'agent', 'staff')),
  content text not null,
  tool_calls jsonb,
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users (id),
  modified_at timestamptz not null default now(),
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
