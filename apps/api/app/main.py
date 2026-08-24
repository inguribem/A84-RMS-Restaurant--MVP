from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .routers import agent, health, menu, restaurants

app = FastAPI(
    title="Cocina Digital API",
    description=(
        "Backend/agente. Dos rutas de acceso a datos, según el doc de "
        "arquitectura: 'simple' (supabase-py + RLS automático, como en "
        "routers/restaurants.py) y 'pesada' (SQLAlchemy + rol app_agent + "
        "SET LOCAL por transacción, como en routers/agent.py)."
    ),
)

# El panel admin (React + Vite) corre en otro origen -- sin esto el navegador
# bloquea las llamadas a la API aunque el JWT sea válido.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(restaurants.router)
app.include_router(menu.router)
app.include_router(agent.router)
