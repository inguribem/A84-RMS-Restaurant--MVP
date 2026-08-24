from pydantic import BaseModel


class CategoryCreate(BaseModel):
    restaurant_id: str
    name: str
    sort_order: int = 0


class CategoryUpdate(BaseModel):
    name: str | None = None
    sort_order: int | None = None


class ItemCreate(BaseModel):
    restaurant_id: str
    category_id: str | None = None
    name: str
    description: str | None = None
    price: float
    is_available: bool = True
    sort_order: int = 0


class ItemUpdate(BaseModel):
    category_id: str | None = None
    name: str | None = None
    description: str | None = None
    price: float | None = None
    is_available: bool | None = None
    sort_order: int | None = None
