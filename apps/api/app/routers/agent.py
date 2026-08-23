from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy import text

from ..config import settings
from ..db import agent_session

router = APIRouter(prefix="/agent", tags=["agent"])


class InboundMessage(BaseModel):
    restaurant_id: str
    from_phone: str
    body: str


@router.post("/whatsapp/inbound")
def handle_inbound_whatsapp(payload: InboundMessage) -> dict:
    """
    Esqueleto de la 'operación pesada': todo lo que orquesta el agente (leer
    disponibilidad, crear reservas, actualizar al cliente, invocar a Claude
    con tool use) corre en una sola transacción con el rol app_agent, nunca
    con `service_role`. `agent_session` fija las variables de sesión que las
    políticas RLS de app_agent necesitan para aislar por restaurant_id.

    TODO (siguiente fase): resolver el actor_id real (usuario de servicio
    'agent' creado en auth.users), registrar el mensaje entrante en
    `conversations`/`messages`, e invocar al agente de Claude con el
    contexto del restaurante y las tools habilitadas según
    `restaurant_features`.
    """
    if not settings.agent_actor_id:
        raise HTTPException(
            status_code=500,
            detail=(
                "Falta AGENT_ACTOR_ID en .env -- toma el uuid que imprimió "
                "scripts/seed_local.py para el usuario 'agent'."
            ),
        )

    with agent_session(
        restaurant_id=payload.restaurant_id,
        actor_id=settings.agent_actor_id,
        actor_type="agent",
    ) as conn:
        conn.execute(
            text(
                """
                insert into customers (restaurant_id, phone_number)
                values (:rid, :phone)
                on conflict (restaurant_id, phone_number) do nothing
                """
            ),
            {"rid": payload.restaurant_id, "phone": payload.from_phone},
        )

    return {"received": True}
