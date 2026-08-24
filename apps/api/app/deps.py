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
    # client.postgrest.auth() NO propaga al cliente de Storage: cada
    # operación de storage3 (upload/update/list/...) arma sus headers a
    # partir de client.storage._headers (fijado una sola vez en el
    # constructor), no de client.storage.session -- sin esto, cualquier
    # llamada a client.storage sale autenticada con la anon key en vez del
    # JWT del usuario, y las políticas de RLS sobre storage.objects (ver
    # 20260823090010_storage.sql) la ven como `anon`, no `authenticated`.
    # No hay API pública en supabase-py 2.x para esto todavía.
    client.storage._headers["Authorization"] = f"Bearer {token}"
    return client
