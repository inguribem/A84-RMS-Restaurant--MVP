import { NavLink } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { RestaurantSwitcher } from './RestaurantSwitcher'

// Cada módulo nuevo del RMS se agrega aquí -- una entrada + su <Route> en
// App.tsx. `comingSoon` son módulos ya planeados (ver CLAUDE.md) que todavía
// no tienen ruta: se muestran deshabilitados para comunicar hacia dónde
// crece el panel, sin fingir que ya funcionan.
const links = [{ to: '/menu', label: 'Menú', icon: '🍽️' }]

const comingSoon = [
  { label: 'Reservas', icon: '🗓️' },
  { label: 'Súper admin', icon: '🛠️' },
]

export function Sidebar() {
  const { session, restaurants, signOut } = useAuth()

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <span className="sidebar-brand-mark">CD</span>
        <div>
          <div className="sidebar-brand-name">Cocina Digital</div>
          <div className="sidebar-brand-sub">Panel</div>
        </div>
      </div>

      <nav className="sidebar-nav">
        {links.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
          >
            <span className="nav-link-icon">{link.icon}</span>
            {link.label}
          </NavLink>
        ))}

        {comingSoon.map((item) => (
          <div className="nav-link disabled" key={item.label}>
            <span className="nav-link-icon">{item.icon}</span>
            {item.label}
            <span className="coming-soon-pill">Pronto</span>
          </div>
        ))}
      </nav>

      <div className="sidebar-footer">
        {restaurants.length > 1 && <RestaurantSwitcher />}
        <div className="sidebar-user">{session?.user.email}</div>
        <button type="button" className="secondary" onClick={() => signOut()}>
          Cerrar sesión
        </button>
      </div>
    </aside>
  )
}
