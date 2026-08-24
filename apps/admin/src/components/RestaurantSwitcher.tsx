import { useAuth } from '../context/AuthContext'

export function RestaurantSwitcher() {
  const { restaurants, restaurantId, setRestaurantId } = useAuth()

  if (restaurants.length <= 1) return null

  return (
    <select
      className="restaurant-switcher"
      value={restaurantId ?? ''}
      onChange={(e) => setRestaurantId(e.target.value)}
    >
      {restaurants.map((restaurant) => (
        <option key={restaurant.id} value={restaurant.id}>
          {restaurant.name}
        </option>
      ))}
    </select>
  )
}
