import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Badge } from './Badge'

interface Item {
  id: string
  name: string
  description: string | null
  price: number
  photo_url: string | null
  is_available: boolean
}

interface SortableItemRowProps {
  item: Item
  currencyFormatter: Intl.NumberFormat
  onEdit: () => void
  onDelete: () => void
}

export function SortableItemRow({ item, currencyFormatter, onEdit, onDelete }: SortableItemRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
  })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  return (
    <tr ref={setNodeRef} style={style}>
      <td className="table-drag-cell" {...attributes} {...listeners} title="Arrastrar para reordenar">
        ⠿
      </td>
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
        <button type="button" className="link-button" onClick={onEdit}>
          Editar
        </button>
        <button type="button" className="link-button danger" onClick={onDelete}>
          Eliminar
        </button>
      </td>
    </tr>
  )
}
