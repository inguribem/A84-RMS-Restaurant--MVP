import uuid

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from supabase import Client

from ..deps import get_supabase_as_user
from ..schemas.menu import CategoryCreate, CategoryUpdate, ItemCreate, ItemUpdate

router = APIRouter(prefix="/menu", tags=["menu"])

ALLOWED_PHOTO_TYPES = {"image/png", "image/jpeg", "image/webp"}


@router.get("/categories")
def list_categories(
    restaurant_id: str, supabase: Client = Depends(get_supabase_as_user)
) -> list[dict]:
    resp = (
        supabase.table("menu_categories")
        .select("id, restaurant_id, name, sort_order")
        .eq("restaurant_id", restaurant_id)
        .order("sort_order")
        .execute()
    )
    return resp.data


@router.post("/categories", status_code=201)
def create_category(
    payload: CategoryCreate, supabase: Client = Depends(get_supabase_as_user)
) -> dict:
    resp = supabase.table("menu_categories").insert(payload.model_dump()).execute()
    return resp.data[0]


@router.patch("/categories/{category_id}")
def update_category(
    category_id: str,
    payload: CategoryUpdate,
    supabase: Client = Depends(get_supabase_as_user),
) -> dict:
    updates = payload.model_dump(exclude_unset=True)
    resp = (
        supabase.table("menu_categories")
        .update(updates)
        .eq("id", category_id)
        .execute()
    )
    if not resp.data:
        raise HTTPException(status_code=404, detail="Categoría no encontrada")
    return resp.data[0]


@router.delete("/categories/{category_id}", status_code=204)
def delete_category(
    category_id: str, supabase: Client = Depends(get_supabase_as_user)
) -> None:
    supabase.table("menu_categories").delete().eq("id", category_id).execute()


@router.get("/items")
def list_items(
    restaurant_id: str, supabase: Client = Depends(get_supabase_as_user)
) -> list[dict]:
    # A diferencia del menú público (anon), aquí no se filtra is_available:
    # el staff necesita ver también los platillos marcados como agotados.
    resp = (
        supabase.table("menu_items")
        .select(
            "id, restaurant_id, category_id, name, description, price, "
            "photo_url, is_available, sort_order"
        )
        .eq("restaurant_id", restaurant_id)
        .order("sort_order")
        .execute()
    )
    return resp.data


@router.post("/items", status_code=201)
def create_item(
    payload: ItemCreate, supabase: Client = Depends(get_supabase_as_user)
) -> dict:
    resp = supabase.table("menu_items").insert(payload.model_dump()).execute()
    return resp.data[0]


@router.patch("/items/{item_id}")
def update_item(
    item_id: str,
    payload: ItemUpdate,
    supabase: Client = Depends(get_supabase_as_user),
) -> dict:
    updates = payload.model_dump(exclude_unset=True)
    resp = supabase.table("menu_items").update(updates).eq("id", item_id).execute()
    if not resp.data:
        raise HTTPException(status_code=404, detail="Platillo no encontrado")
    return resp.data[0]


@router.delete("/items/{item_id}", status_code=204)
def delete_item(item_id: str, supabase: Client = Depends(get_supabase_as_user)) -> None:
    supabase.table("menu_items").delete().eq("id", item_id).execute()


@router.post("/items/{item_id}/photo")
async def upload_item_photo(
    item_id: str,
    file: UploadFile,
    supabase: Client = Depends(get_supabase_as_user),
) -> dict:
    """
    Sube la foto al bucket `menu-photos` con el cliente autenticado del
    usuario (no service_role) para que las políticas de RLS de
    20260823090010_storage.sql decidan si puede escribir ahí -- el mismo
    principio que el resto de la ruta "simple".
    """
    if file.content_type not in ALLOWED_PHOTO_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Tipo de archivo no permitido: {file.content_type}",
        )

    item_resp = (
        supabase.table("menu_items")
        .select("id, restaurant_id")
        .eq("id", item_id)
        .maybe_single()
        .execute()
    )
    if not item_resp.data:
        raise HTTPException(status_code=404, detail="Platillo no encontrado")
    restaurant_id = item_resp.data["restaurant_id"]

    extension = (file.filename or "").rsplit(".", 1)[-1].lower() if "." in (file.filename or "") else "jpg"
    path = f"{restaurant_id}/{item_id}-{uuid.uuid4().hex}.{extension}"
    contents = await file.read()

    supabase.storage.from_("menu-photos").upload(
        path, contents, {"content-type": file.content_type}
    )
    public_url = supabase.storage.from_("menu-photos").get_public_url(path)

    resp = (
        supabase.table("menu_items")
        .update({"photo_url": public_url})
        .eq("id", item_id)
        .execute()
    )
    return resp.data[0]
