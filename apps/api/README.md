# API / agente (FastAPI)

Esqueleto del backend. Implementa las dos rutas de acceso a datos que
definimos en la arquitectura:

| Ruta | Cuándo | Cómo | Ejemplo |
|---|---|---|---|
| **Simple** | El endpoint solo necesita "lo que ese usuario puede ver/hacer" | `supabase-py` con el JWT del usuario -- RLS decide, el código no filtra nada | `app/routers/restaurants.py` |
| **Pesada** | Orquestación multi-tabla, lógica del agente, automatizaciones | SQLAlchemy + rol `app_agent` (nunca `service_role`) + `SET LOCAL` por transacción | `app/routers/agent.py`, `app/db.py` |

Ver `claude/arquitectura-sistema-restaurante.md` en el proyecto de Claude
para el detalle completo de por qué existe esta división.

## Desarrollo local

Requiere el stack de Supabase de la raíz del repo corriendo (`supabase start`)
y haber corrido `scripts/seed_local.py` al menos una vez.

```bash
cd apps/api
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# completa .env: SUPABASE_URL, SUPABASE_ANON_KEY (de `supabase status`) y
# AGENT_ACTOR_ID (el uuid que imprimió seed_local.py para "agent")
uvicorn app.main:app --reload --port 8000
```

Prueba:

```bash
curl http://localhost:8000/health
```

Para probar la ruta "simple" necesitas un access_token real de un usuario
sembrado (obtenlo iniciando sesión contra `SUPABASE_URL` con
`supabase-py`/`supabase-js`, o vía la API REST de auth con email+password
del usuario que creaste en `seed_local.py`):

```bash
curl http://localhost:8000/restaurants/mine \
  -H "Authorization: Bearer <access_token>"
```

Para la ruta "pesada":

```bash
curl -X POST http://localhost:8000/agent/whatsapp/inbound \
  -H "Content-Type: application/json" \
  -d '{"restaurant_id": "11111111-1111-1111-1111-111111111111", "from_phone": "+52-555-9999", "body": "hola"}'
```

## Qué falta (siguiente fase)

Este es un esqueleto, no el agente completo. Falta:

- Verificación real del JWT de Supabase en la ruta simple (hoy se confía en
  que PostgREST/RLS rechacen lo que no corresponda; para lógica de
  autorización adicional en FastAPI hace falta decodificar y validar el
  token con `SUPABASE_JWT_SECRET`).
- El contrato de tools para el agente de WhatsApp (`consultar_disponibilidad`,
  `crear_reserva`, etc.) e integración con la API de Claude.
- Registrar los mensajes entrantes/salientes en `conversations`/`messages`.
- Filtrar qué tools se ofrecen al agente según `restaurant_features` (los
  features activos del restaurante).
- Webhook real de WhatsApp Cloud API/Twilio (hoy `agent/whatsapp/inbound`
  es un endpoint genérico de prueba, no el webhook real).
