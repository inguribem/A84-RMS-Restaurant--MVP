from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """
    Config leída de variables de entorno / .env. Ver .env.example para el
    significado de cada campo -- en particular, DATABASE_URL debe apuntar
    al rol `app_agent` (nunca a `service_role`, que tiene BYPASSRLS y
    saltaría toda la seguridad por tenant).
    """

    database_url: str
    supabase_url: str
    supabase_anon_key: str
    supabase_jwt_secret: str | None = None

    # uuid del usuario de servicio "agent" que siembra scripts/seed_local.py
    # (auth.users). El router de agent.py lo necesita como created_by/actor
    # para las escrituras automatizadas -- sin esto, esas escrituras fallan
    # porque created_by referencia auth.users(id).
    agent_actor_id: str | None = None

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
