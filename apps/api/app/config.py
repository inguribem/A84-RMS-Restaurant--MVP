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

    # Orígenes permitidos para CORS, separados por comas (el panel admin en
    # React + Vite corre en otro origen que la API). Default: puerto de dev
    # de Vite.
    cors_origins: str = "http://localhost:5173"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


settings = Settings()
