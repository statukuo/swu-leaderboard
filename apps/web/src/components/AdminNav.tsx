import { NavLink } from 'react-router';

export function AdminNav() {
  return (
    <nav className="subnav" aria-label="Admin sections">
      <NavLink to="/admin" end>
        Users
      </NavLink>
      <NavLink to="/admin/seasons">Seasons</NavLink>
      <NavLink to="/admin/matches">Matches</NavLink>
      <NavLink to="/admin/alerts">Alerts</NavLink>
      <NavLink to="/admin/meta">META</NavLink>
      <NavLink to="/admin/cards">Cards</NavLink>
    </nav>
  );
}
