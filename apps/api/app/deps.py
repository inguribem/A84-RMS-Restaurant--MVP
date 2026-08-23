from fastapi import Header, HTTPException
from supabase import Client, create_client

from .config import settings


def get_supabase_as_user(authorization: str = Header(...)) -> Client:
    """
    Dependencia para la "ruta simple": crea un cliente supabase-py y le
    adjunta el JWT del usuario (el que el panel de admin ya tiene tras el
    login con Supabase Auth), para que PostgREST aplique RLS como
    `authenticated` -- este endpoint nunca decide qué puede ver el usuario,
    eso ya lo deciden las políticas de la base de datos.
    """
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=401,
            detail="Falta el header Authorization: Bearer <access_token de Supabase>",
        )
    token = authorization.split(" ", 1)[1]

    client = create_client(settings.supabase_url, settings.supabase_anon_key)
    client.postgrest.auth(token)
    return client
