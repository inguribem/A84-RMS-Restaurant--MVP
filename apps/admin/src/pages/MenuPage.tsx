import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../context/AuthContext'
import { Modal } from '../components/Modal'
import { Badge } from '../components/Badge'
import { api } from '../lib/api'

interface Category {
  id: string
  restaurant_id: string
  name: string
  sort_order: number
}

interface Item {
  id: string
  restaurant_id: string
  category_id: string | null
  name: string
  description: string | null
  price: number
  photo_url: string | null
  is_available: boolean
  sort_order: number
}

const NO_CATEGORY = 'sin-categoria'
const currencyFormatter = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })

const emptyItemForm = {
  name: '',
  description: '',
  price: '',
  category_id: '',
  is_available: true,
}

export function MenuPage() {
  const { restaurantId, restaurants } = useAuth()
  const restaurant = restaurants.find((r) => r.id === restaurantId)

  const [categories, setCategories] = useState<Category[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [categoryModalOpen, setCategoryModalOpen] = useState(false)
  const [editingCategory, setEditingCategory] = useState<Category | null>(null)
  const [categoryName, setCategoryName] = useState('')
  const [savingCategory, setSavingCategory] = useState(false)

  const [itemModalOpen, setItemModalOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<Item | null>(null)
  const [itemForm, setItemForm] = useState(emptyItemForm)
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)
  const [savingItem, setSavingItem] = useState(false)

  useEffect(() => {
    if (!restaurantId) return
    loadData()
  }, [restaurantId])

  function loadData() {
    setLoading(true)
    setError(null)
    Promise.all([
      api.get(`/menu/categories?restaurant_id=${restaurantId}`),
      api.get(`/menu/items?restaurant_id=${restaurantId}`),
    ])
      .then(([categoriesData, itemsData]) => {
        setCategories(categoriesData)
        setItems(itemsData)
      })
      .catch(reportError)
      .finally(() => setLoading(false))
  }

  function reportError(err: unknown) {
    setError(err instanceof Error ? err.message : String(err))
  }

  // -------------------------------------------------------------- categorías
  function openCategoryModal(category?: Category) {
    setEditingCategory(category ?? null)
    setCategoryName(category?.name ?? '')
    setCategoryModalOpen(true)
  }

  function closeCategoryModal() {
    setCategoryModalOpen(false)
    setEditingCategory(null)
    setCategoryName('')
  }

  async function submitCategory(e: FormEvent) {
    e.preventDefault()
    if (!restaurantId || !categoryName.trim()) return
    setSavingCategory(true)
    try {
      if (editingCategory) {
        const updated = await api.patch(`/menu/categories/${editingCategory.id}`, {
          name: categoryName.trim(),
        })
        setCategories((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
      } else {
        const created = await api.post('/menu/categories', {
          restaurant_id: restaurantId,
          name: categoryName.trim(),
          sort_order: categories.length,
        })
        setCategories((prev) => [...prev, created])
      }
      closeCategoryModal()
    } catch (err) {
      reportError(err)
    } finally {
      setSavingCategory(false)
    }
  }

  async function deleteCategory(category: Category) {
    if (!confirm(`¿Eliminar la categoría "${category.name}"? Los platillos quedan sin categoría.`)) return
    try {
      await api.delete(`/menu/categories/${category.id}`)
      setCategories((prev) => prev.filter((c) => c.id !== category.id))
      setItems((prev) =>
        prev.map((item) => (item.category_id === category.id ? { ...item, category_id: null } : item))
      )
    } catch (err) {
      reportError(err)
    }
  }

  // --------------------------------------------------------------- platillos
  function openItemModal(item?: Item, defaultCategoryId?: string) {
    setEditingItem(item ?? null)
    setItemForm(
      item
        ? {
            name: item.name,
            description: item.description ?? '',
            price: String(item.price),
            category_id: item.category_id ?? '',
            is_available: item.is_available,
          }
        : { ...emptyItemForm, category_id: defaultCategoryId ?? '' }
    )
    setPhotoFile(null)
    setPhotoPreview(item?.photo_url ?? null)
    setItemModalOpen(true)
  }

  function closeItemModal() {
    setItemModalOpen(false)
    setEditingItem(null)
    setItemForm(emptyItemForm)
    setPhotoFile(null)
    setPhotoPreview(null)
  }

  function handlePhotoChange(file: File | undefined) {
    if (!file) return
    setPhotoFile(file)
    setPhotoPreview(URL.createObjectURL(file))
  }

  async function submitItem(e: FormEvent) {
    e.preventDefault()
    if (!restaurantId || !itemForm.name.trim() || !itemForm.price) return
    setSavingItem(true)
    try {
      const payload = {
        name: itemForm.name.trim(),
        description: itemForm.description.trim() || null,
        price: parseFloat(itemForm.price),
        category_id: itemForm.category_id || null,
        is_available: itemForm.is_available,
      }

      let saved: Item
      if (editingItem) {
        saved = await api.patch(`/menu/items/${editingItem.id}`, payload)
      } else {
        saved = await api.post('/menu/items', { ...payload, restaurant_id: restaurantId })
      }

      if (photoFile) {
        saved = await api.uploadFile(`/menu/items/${saved.id}/photo`, photoFile)
      }

      setItems((prev) => {
        const exists = prev.some((i) => i.id === saved.id)
        return exists ? prev.map((i) => (i.id === saved.id ? saved : i)) : [...prev, saved]
      })
      closeItemModal()
    } catch (err) {
      reportError(err)
    } finally {
      setSavingItem(false)
    }
  }

  async function deleteItem(item: Item) {
    if (!confirm(`¿Eliminar "${item.name}"?`)) return
    try {
      await api.delete(`/menu/items/${item.id}`)
      setItems((prev) => prev.filter((i) => i.id !== item.id))
    } catch (err) {
      reportError(err)
    }
  }

  if (loading) return <p className="loading">Cargando menú…</p>

  const itemsByCategory = new Map<string, Item[]>()
  for (const item of items) {
    const key = item.category_id ?? NO_CATEGORY
    const list = itemsByCategory.get(key) ?? []
    list.push(item)
    itemsByCategory.set(key, list)
  }

  const sections: { category: Category | null; items: Item[] }[] = [
    ...categories.map((category) => ({ category, items: itemsByCategory.get(category.id) ?? [] })),
  ]
  const uncategorized = itemsByCategory.get(NO_CATEGORY) ?? []
  if (uncategorized.length > 0) sections.push({ category: null, items: uncategorized })

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Menú</h1>
          {restaurant && <p className="page-subtitle">{restaurant.name}</p>}
        </div>
        <div className="page-header-actions">
          <button type="button" className="secondary" onClick={() => openCategoryModal()}>
            + Categoría
          </button>
          <button type="button" onClick={() => openItemModal()}>
            + Platillo
          </button>
        </div>
      </div>

      {error && <p className="error">{error}</p>}

      {categories.length > 0 && (
        <div className="category-chips">
          {categories.map((category) => (
            <div className="category-chip" key={category.id}>
              <span>{category.name}</span>
              <button type="button" className="chip-icon" onClick={() => openCategoryModal(category)} title="Editar">
                ✏️
              </button>
              <button
                type="button"
                className="chip-icon"
                onClick={() => deleteCategory(category)}
                title="Eliminar"
              >
                🗑️
              </button>
            </div>
          ))}
        </div>
      )}

      {sections.map(({ category, items: sectionItems }) => (
        <section className="card" key={category?.id ?? NO_CATEGORY}>
          <div className="card-header">
            <h2>{category?.name ?? 'Sin categoría'}</h2>
            <button
              type="button"
              className="secondary small"
              onClick={() => openItemModal(undefined, category?.id)}
            >
              + Platillo
            </button>
          </div>

          <table className="table">
            <thead>
              <tr>
                <th />
                <th>Nombre</th>
                <th>Descripción</th>
                <th>Precio</th>
                <th>Estado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {sectionItems.length === 0 && (
                <tr>
                  <td colSpan={6} className="empty-state">
                    Todavía no hay platillos en esta categoría.
                  </td>
                </tr>
              )}
              {sectionItems.map((item) => (
                <tr key={item.id}>
                  <td className="table-photo-cell">
                    {item.photo_url ? (
                      <img className="table-photo" src={item.photo_url} alt={item.name} />
                    ) : (
                      <div className="table-photo table-photo-placeholder" />
                    )}
                  </td>
                  <td className="table-name-cell">{item.name}</td>
                  <td className="table-desc-cell">{item.description}</td>
                  <td>{currencyFormatter.format(item.price)}</td>
                  <td>
                    <Badge tone={item.is_available ? 'success' : 'neutral'}>
                      {item.is_available ? 'Disponible' : 'No disponible'}
                    </Badge>
                  </td>
                  <td className="table-actions">
                    <button type="button" className="link-button" onClick={() => openItemModal(item)}>
                      Editar
                    </button>
                    <button type="button" className="link-button danger" onClick={() => deleteItem(item)}>
                      Eliminar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}

      {categoryModalOpen && (
        <Modal title={editingCategory ? 'Editar categoría' : 'Nueva categoría'} onClose={closeCategoryModal} width={360}>
          <form className="form" onSubmit={submitCategory}>
            <label>
              Nombre
              <input
                value={categoryName}
                onChange={(e) => setCategoryName(e.target.value)}
                autoFocus
                required
              />
            </label>
            <div className="form-actions">
              <button type="button" className="secondary" onClick={closeCategoryModal}>
                Cancelar
              </button>
              <button type="submit" disabled={savingCategory}>
                {savingCategory ? 'Guardando…' : 'Guardar'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {itemModalOpen && (
        <Modal title={editingItem ? 'Editar platillo' : 'Nuevo platillo'} onClose={closeItemModal} width={480}>
          <form className="form" onSubmit={submitItem}>
            <label className="photo-upload-field">
              {photoPreview ? (
                <img src={photoPreview} alt="" />
              ) : (
                <span className="photo-placeholder">+</span>
              )}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => handlePhotoChange(e.target.files?.[0])}
              />
            </label>

            <label>
              Nombre
              <input
                value={itemForm.name}
                onChange={(e) => setItemForm((prev) => ({ ...prev, name: e.target.value }))}
                required
              />
            </label>

            <label>
              Descripción
              <textarea
                value={itemForm.description}
                onChange={(e) => setItemForm((prev) => ({ ...prev, description: e.target.value }))}
              />
            </label>

            <div className="form-row">
              <label>
                Precio
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={itemForm.price}
                  onChange={(e) => setItemForm((prev) => ({ ...prev, price: e.target.value }))}
                  required
                />
              </label>
              <label>
                Categoría
                <select
                  value={itemForm.category_id}
                  onChange={(e) => setItemForm((prev) => ({ ...prev, category_id: e.target.value }))}
                >
                  <option value="">Sin categoría</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="available-toggle">
              <input
                type="checkbox"
                checked={itemForm.is_available}
                onChange={(e) => setItemForm((prev) => ({ ...prev, is_available: e.target.checked }))}
              />
              Disponible
            </label>

            <div className="form-actions">
              <button type="button" className="secondary" onClick={closeItemModal}>
                Cancelar
              </button>
              <button type="submit" disabled={savingItem}>
                {savingItem ? 'Guardando…' : 'Guardar'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
