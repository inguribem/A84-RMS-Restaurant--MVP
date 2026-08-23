from fastapi import FastAPI

from .routers import agent, health, restaurants

app = FastAPI(
    title="Cocina Digital API",
    description=(
        "Backend/agente. Dos rutas de acceso a datos, según el doc de "
        "arquitectura: 'simple' (supabase-py + RLS automático, como en "
        "routers/restaurants.py) y 'pesada' (SQLAlchemy + rol app_agent + "
        "SET LOCAL por transacción, como en routers/agent.py)."
    ),
)

app.include_router(health.router)
app.include_router(restaurants.router)
app.include_router(agent.router)
