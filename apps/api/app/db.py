from contextlib import contextmanager

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Connection

from .config import settings

# Pool de conexiones compartido, todas autenticadas como app_agent.
# Justo porque el pool se comparte entre requests/tenants es que las
# variables de sesión (`app.current_restaurant_id`, etc.) NO se pueden fijar
# una sola vez por conexión -- hay que fijarlas en cada transacción.
engine = create_engine(settings.database_url, pool_pre_ping=True)


@contextmanager
def agent_session(restaurant_id: str, actor_id: str, actor_type: str = "agent") -> Connection:
    """
    Abre una transacción con el rol app_agent y fija, con SET LOCAL (o sea:
    solo válido dentro de esta transacción), las variables de sesión que las
    políticas RLS de app_agent leen vía current_setting(...).

    Usar así, siempre dentro de un `with`:

        with agent_session(restaurant_id, actor_id) as conn:
            conn.execute(text("insert into ..."), {...})
            conn.execute(text("update ..."), {...})
        # al salir del `with` sin excepción, se hace commit

    Todo lo que se ejecute dentro del `with` queda bajo las mismas políticas
    RLS de app_agent (ver supabase/migrations/20260823090008_rls_policies.sql)
    -- es decir, sigue sin poder tocar filas de otro restaurant_id, aunque el
    rol tenga permisos amplios a nivel de tabla.
    """
    with engine.begin() as conn:
        conn.execute(text("SET LOCAL app.current_restaurant_id = :rid"), {"rid": restaurant_id})
        conn.execute(text("SET LOCAL app.current_actor_id = :aid"), {"aid": actor_id})
        conn.execute(text("SET LOCAL app.current_actor_type = :atype"), {"atype": actor_type})
        yield conn
