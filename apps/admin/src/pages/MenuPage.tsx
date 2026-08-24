import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../context/AuthContext'
import { RestaurantSwitcher } from '../components/RestaurantSwitcher'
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

const currencyFormatter = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })

export function MenuPage() {
  const { restaurantId, signOut } = useAuth()
  const [categories, setCategories] = useState<Category[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [newCategoryName, setNewCategoryName] = useState('')
  const [newItem, setNewItem] = useState({ name: '', price: '', category_id: '' })

  useEffect(() => {
    if (!restaurantId) return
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
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [restaurantId])

  function reportError(err: unknown) {
    setError(err instanceof Error ? err.message : String(err))
  }

  async function addCategory(e: FormEvent) {
    e.preventDefault()
    if (!restaurantId || !newCategoryName.trim()) return
    try {
      const created = await api.post('/menu/categories', {
        restaurant_id: restaurantId,
        name: newCategoryName.trim(),
        sort_order: categories.length,
      })
      setCategories((prev) => [...prev, created])
      setNewCategoryName('')
    } catch (err) {
      reportError(err)
    }
  }

  async function renameCategory(category: Category, name: string) {
    if (name === category.name) return
    try {
      const updated = await api.patch(`/menu/categories/${category.id}`, { name })
      setCategories((prev) => prev.map((c) => (c.id === category.id ? updated : c)))
    } catch (err) {
      reportError(err)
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

  async function addItem(e: FormEvent) {
    e.preventDefault()
    if (!restaurantId || !newItem.name.trim() || !newItem.price) return
    try {
      const created = await api.post('/menu/items', {
        restaurant_id: restaurantId,
        category_id: newItem.category_id || null,
        name: newItem.name.trim(),
        price: parseFloat(newItem.price),
      })
      setItems((prev) => [...prev, created])
      setNewItem({ name: '', price: '', category_id: '' })
    } catch (err) {
      reportError(err)
    }
  }

  async function updateItem(item: Item, updates: Partial<Item>) {
    try {
      const updated = await api.patch(`/menu/items/${item.id}`, updates)
      setItems((prev) => prev.map((i) => (i.id === item.id ? updated : i)))
    } catch (err) {
      reportError(err)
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

  async function uploadPhoto(item: Item, file: File) {
    try {
      const updated = await api.uploadFile(`/menu/items/${item.id}/photo`, file)
      setItems((prev) => prev.map((i) => (i.id === item.id ? updated : i)))
    } catch (err) {
      reportError(err)
    }
  }

  if (loading) return <p className="loading">Cargando menú…</p>

  const itemsByCategory = new Map<string, Item[]>()
  const sinCategoria: Item[] = []
  for (const item of items) {
    if (item.category_id) {
      const list = itemsByCategory.get(item.category_id) ?? []
      list.push(item)
      itemsByCategory.set(item.category_id, list)
    } else {
      sinCategoria.push(item)
    }
  }

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <h1>Menú</h1>
          <RestaurantSwitcher />
        </div>
        <button className="secondary" onClick={() => signOut()}>
          Cerrar sesión
        </button>
      </header>

      {error && <p className="error">{error}</p>}

      {[...categories, null].map((category) => {
        const categoryItems = category ? itemsByCategory.get(category.id) ?? [] : sinCategoria
        if (!category && categoryItems.length === 0) return null

        return (
          <section className="category-block" key={category?.id ?? 'sin-categoria'}>
            <div className="category-block-header">
              {category ? (
                <>
                  <input
                    className="category-name-input"
                    defaultValue={category.name}
                    onBlur={(e) => renameCategory(category, e.target.value)}
                  />
                  <button className="link-danger" onClick={() => deleteCategory(category)}>
                    Eliminar categoría
                  </button>
                </>
              ) : (
                <h2>Sin categoría</h2>
              )}
            </div>

            <ul className="item-list">
              {categoryItems.map((item) => (
                <li className="item-row" key={item.id}>
                  <label className="photo-upload">
                    {item.photo_url ? (
                      <img src={item.photo_url} alt={item.name} />
                    ) : (
                      <span className="photo-placeholder">+</span>
                    )}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        if (file) uploadPhoto(item, file)
                      }}
                    />
                  </label>

                  <div className="item-fields">
                    <input
                      className="item-name-input"
                      defaultValue={item.name}
                      onBlur={(e) => {
                        if (e.target.value !== item.name) updateItem(item, { name: e.target.value })
                      }}
                    />
                    <textarea
                      className="item-desc-input"
                      defaultValue={item.description ?? ''}
                      placeholder="Descripción"
                      onBlur={(e) => {
                        if (e.target.value !== (item.description ?? '')) {
                          updateItem(item, { description: e.target.value || null })
                        }
                      }}
                    />
                    <div className="item-controls">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="item-price-input"
                        defaultValue={item.price}
                        onBlur={(e) => {
                          const price = parseFloat(e.target.value)
                          if (!Number.isNaN(price) && price !== item.price) updateItem(item, { price })
                        }}
                      />
                      <select
                        value={item.category_id ?? ''}
                        onChange={(e) => updateItem(item, { category_id: e.target.value || null })}
                      >
                        <option value="">Sin categoría</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <label className="available-toggle">
                        <input
                          type="checkbox"
                          checked={item.is_available}
                          onChange={(e) => updateItem(item, { is_available: e.target.checked })}
                        />
                        Disponible
                      </label>
                      <span className="item-price-preview">{currencyFormatter.format(item.price)}</span>
                      <button className="link-danger" onClick={() => deleteItem(item)}>
                        Eliminar
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )
      })}

      <section className="new-item-form">
        <h2>Agregar categoría</h2>
        <form onSubmit={addCategory}>
          <input
            placeholder="Nombre de la categoría"
            value={newCategoryName}
            onChange={(e) => setNewCategoryName(e.target.value)}
          />
          <button type="submit">Agregar</button>
        </form>

        <h2>Agregar platillo</h2>
        <form onSubmit={addItem}>
          <input
            placeholder="Nombre"
            value={newItem.name}
            onChange={(e) => setNewItem((prev) => ({ ...prev, name: e.target.value }))}
          />
          <input
            type="number"
            step="0.01"
            min="0"
            placeholder="Precio"
            value={newItem.price}
            onChange={(e) => setNewItem((prev) => ({ ...prev, price: e.target.value }))}
          />
          <select
            value={newItem.category_id}
            onChange={(e) => setNewItem((prev) => ({ ...prev, category_id: e.target.value }))}
          >
            <option value="">Sin categoría</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button type="submit">Agregar</button>
        </form>
      </section>
    </main>
  )
}
