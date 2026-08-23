#!/usr/bin/env python3
"""
Crea los usuarios de prueba vía la Admin API de Supabase (auth.users real,
con todas las columnas que GoTrue requiere) y luego siembra los datos de
negocio (dos restaurantes, para poder probar aislamiento) conectándose
directo a Postgres.

Uso:
    pip install -r requirements.txt
    python scripts/seed_local.py

Requiere que `supabase start` ya esté corriendo. Lee la URL/keys de variables
de entorno; si no las defines, usa los valores por defecto que imprime
`supabase status` en una instalación local nueva.
"""
import os
import sys
import requests
import psycopg2

SUPABASE_URL = os.environ.get("SUPABASE_URL", "http://localhost:54321")
SERVICE_ROLE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
DB_URL = os.environ.get(
    "SUPABASE_DB_URL", "postgresql://postgres:postgres@localhost:54322/postgres"
)

if not SERVICE_ROLE_KEY:
    sys.exit(
        "Falta SUPABASE_SERVICE_ROLE_KEY. Corre `supabase status` y expórtala:\n"
        "  export SUPABASE_SERVICE_ROLE_KEY='eyJ...'"
    )

USERS = {
    "agent": "agente@sistema.interno",
    "system": "automatizaciones@sistema.interno",
    "admin": "admin@cocinadigital.dev",
    "owner_a": "owner@lafonda.dev",
    "staff_a": "mesero@lafonda.dev",
    "owner_b": "owner@elbuensabor.dev",
}

RESTAURANT_A = "11111111-1111-1111-1111-111111111111"
RESTAURANT_B = "22222222-2222-2222-2222-222222222222"
CATEGORY_A1 = "aaaaaaaa-0000-0000-0000-000000000001"
CATEGORY_A2 = "aaaaaaaa-0000-0000-0000-000000000002"
CATEGORY_B1 = "bbbbbbbb-0000-0000-0000-000000000001"


def create_user(email: str) -> str:
    resp = requests.post(
        f"{SUPABASE_URL}/auth/v1/admin/users",
        headers={
            "apikey": SERVICE_ROLE_KEY,
            "Authorization": f"Bearer {SERVICE_ROLE_KEY}",
            "Content-Type": "application/json",
        },
        json={"email": email, "password": "dev-only-not-real", "email_confirm": True},
        timeout=10,
    )
    resp.raise_for_status()
    return resp.json()["id"]


def main() -> None:
    print("Creando usuarios de prueba vía la Admin API...")
    ids = {}
    for key, email in USERS.items():
        ids[key] = create_user(email)
        print(f"  {key:10s} -> {ids[key]}  ({email})")

    print("\nSembrando datos de negocio...")
    conn = psycopg2.connect(DB_URL)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("set local app.current_actor_id = %s", (ids["admin"],))

            cur.execute(
                "insert into platform_admins (user_id) values (%s)", (ids["admin"],)
            )

            cur.execute(
                """
                insert into features (key, name, description) values
                  ('menu_digital', 'Menú digital', 'Menú público por QR/link'),
                  ('whatsapp_agent', 'Agente de WhatsApp', 'Chatbot informativo por WhatsApp'),
                  ('reservas', 'Reservas', 'Agente de reservas por WhatsApp + panel'),
                  ('programa_lealtad', 'Programa de lealtad', 'Puntos y recompensas'),
                  ('analitica', 'Analítica', 'Dashboard de métricas para el dueño')
                on conflict (key) do nothing
                """
            )

            cur.execute(
                """
                insert into restaurants (id, slug, name, whatsapp_number, address) values
                  (%s, 'la-fonda', 'La Fonda', '+52-555-0101', 'Av. Reforma 100'),
                  (%s, 'el-buen-sabor', 'El Buen Sabor', '+52-555-0202', 'Calle Juárez 50')
                """,
                (RESTAURANT_A, RESTAURANT_B),
            )

            cur.execute(
                """
                insert into restaurant_staff (user_id, restaurant_id, role) values
                  (%s, %s, 'owner'),
                  (%s, %s, 'staff'),
                  (%s, %s, 'owner')
                """,
                (
                    ids["owner_a"], RESTAURANT_A,
                    ids["staff_a"], RESTAURANT_A,
                    ids["owner_b"], RESTAURANT_B,
                ),
            )

            cur.execute(
                """
                insert into restaurant_features (restaurant_id, feature_key, enabled) values
                  (%s, 'menu_digital', true),
                  (%s, 'whatsapp_agent', true),
                  (%s, 'reservas', true),
                  (%s, 'menu_digital', true),
                  (%s, 'whatsapp_agent', true),
                  (%s, 'reservas', false)
                """,
                (RESTAURANT_A, RESTAURANT_A, RESTAURANT_A, RESTAURANT_B, RESTAURANT_B, RESTAURANT_B),
            )

            cur.execute(
                """
                insert into menu_categories (id, restaurant_id, name, sort_order) values
                  (%s, %s, 'Entradas', 1),
                  (%s, %s, 'Fuertes', 2),
                  (%s, %s, 'Entradas', 1)
                """,
                (CATEGORY_A1, RESTAURANT_A, CATEGORY_A2, RESTAURANT_A, CATEGORY_B1, RESTAURANT_B),
            )

            cur.execute(
                """
                insert into menu_items (restaurant_id, category_id, name, description, price, is_available) values
                  (%s, %s, 'Guacamole', 'Con totopos', 85.00, true),
                  (%s, %s, 'Mole poblano', 'Con pollo', 165.00, true),
                  (%s, %s, 'Cochinita pibil', 'Agotada hoy', 150.00, false),
                  (%s, %s, 'Ceviche', 'De pescado blanco', 120.00, true)
                """,
                (
                    RESTAURANT_A, CATEGORY_A1,
                    RESTAURANT_A, CATEGORY_A2,
                    RESTAURANT_A, CATEGORY_A2,
                    RESTAURANT_B, CATEGORY_B1,
                ),
            )

            cur.execute(
                """
                insert into customers (restaurant_id, phone_number, name) values
                  (%s, '+52-555-1000', 'Ana Pérez'),
                  (%s, '+52-555-2000', 'Luis Gómez')
                """,
                (RESTAURANT_A, RESTAURANT_B),
            )
        print("Listo. Datos de prueba sembrados.")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
