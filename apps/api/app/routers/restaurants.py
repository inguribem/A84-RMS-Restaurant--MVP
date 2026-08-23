from fastapi import APIRouter, Depends
from supabase import Client

from ..deps import get_supabase_as_user

router = APIRouter(prefix="/restaurants", tags=["restaurants"])


@router.get("/mine")
def my_restaurants(supabase: Client = Depends(get_supabase_as_user)) -> list[dict]:
    """
    Ejemplo de 'operación simple' (ver la tabla de rutas de acceso en el
    doc de arquitectura): no hay lógica de negocio aquí, solo se reenvía la
    consulta a Supabase con el JWT del usuario. La política
    `staff_manage_own_restaurant` ya filtra a "los restaurantes donde este
    usuario tiene staff, o todos si es platform admin" -- este endpoint no
    necesita saber nada de eso.
    """
    resp = supabase.table("restaurants").select("id, slug, name, is_active").execute()
    return resp.data
