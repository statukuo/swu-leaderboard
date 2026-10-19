import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../hooks/useAuth';
import { useNotifications } from '../hooks/useNotifications';
import { COLLAPSED_NAV, useMediaQuery } from '../hooks/useMediaQuery';
import { BellIcon, CloseIcon, MenuIcon } from './icons';
import './Layout.less';

export function Layout() {
  const { user, logout } = useAuth();
  const { notifications } = useNotifications();
  const count = notifications.length;
  const navigate = useNavigate();
  const location = useLocation();

  // On narrow screens the navigation lives in a slide-in menu; the notification bell stays in the bar.
  const collapsed = useMediaQuery(COLLAPSED_NAV);
  const [menuOpen, setMenuOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLElement>(null);
  const showMenu = collapsed && menuOpen;

  // Close when navigating or when the screen gets wide enough for the full bar.
  useEffect(() => setMenuOpen(false), [location.pathname, collapsed]);

  // While open: no page scroll behind it, focus inside it.
  useEffect(() => {
    if (!showMenu) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    menuRef.current?.querySelector<HTMLElement>('a, button')?.focus();
    return () => {
      document.body.style.overflow = previous;
    };
  }, [showMenu]);

  function closeMenu() {
    setMenuOpen(false);
    toggleRef.current?.focus();
  }

  function handleMenuKey(e: KeyboardEvent<HTMLElement>) {
    if (e.key === 'Escape' && showMenu) closeMenu();
  }

  async function handleLogout() {
    // Leave protected pages first, otherwise they redirect to /login once the user is cleared.
    navigate('/');
    await logout();
  }

  return (
    <div className="layout">
      <header className="layout__header">
        <div className="layout__bar">
          <Link to="/" className="layout__brand" aria-label="SWU Leaderboard, home">
            <span className="layout__brand-mark" aria-hidden="true">
              SWU
            </span>
            <span className="layout__brand-text" aria-hidden="true">
              Leaderboard
            </span>
          </Link>

          {user && (
            <NavLink
              to="/notifications"
              className="layout__bell"
              aria-label={count > 0 ? `Notifications (${count})` : 'Notifications'}
            >
              <BellIcon />
              {count > 0 && <span className="layout__count">{count}</span>}
            </NavLink>
          )}

          <button
            ref={toggleRef}
            type="button"
            className="layout__menu-toggle"
            aria-label="Menu"
            aria-expanded={showMenu}
            aria-controls="main-nav"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <MenuIcon />
          </button>

          {showMenu && <div className="layout__backdrop" aria-hidden="true" onClick={closeMenu} />}

          <nav
            id="main-nav"
            ref={menuRef}
            className={`layout__nav${showMenu ? ' layout__nav--open' : ''}`}
            aria-label="Main"
            // A closed slide-in menu must not be reachable with the keyboard or screen readers.
            inert={collapsed && !menuOpen}
            onKeyDown={handleMenuKey}
          >
            {collapsed && (
              <div className="layout__menu-header">
                <span className="layout__menu-title">Menu</span>
                <button type="button" className="layout__menu-close" aria-label="Close menu" onClick={closeMenu}>
                  <CloseIcon />
                </button>
              </div>
            )}
            {user ? (
              <>
                <NavLink to="/" end>
                  Leaderboard
                </NavLink>
                <NavLink to="/matches">Report game</NavLink>
                {collapsed && (
                  <NavLink to="/notifications" className="layout__menu-notifications">
                    Notifications
                    {count > 0 && <span className="layout__menu-count">{count}</span>}
                  </NavLink>
                )}
                <NavLink to="/account">Account</NavLink>
                {user.role === 'admin' && <NavLink to="/admin">Admin</NavLink>}
                <span className="layout__user" title="Logged in as">
                  {user.displayName}
                </span>
                <button type="button" className="btn btn--small layout__logout" onClick={handleLogout}>
                  Log out
                </button>
              </>
            ) : (
              <>
                <NavLink to="/" end>
                  Leaderboard
                </NavLink>
                <NavLink to="/login">Log in</NavLink>
                <Link to="/register" className="btn btn--primary btn--small">
                  Create account
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>
      <main className="layout__main">
        <Outlet />
      </main>
      <footer className="layout__footer">
        <p>
          Fan-made community leaderboard. Not affiliated with or endorsed by Lucasfilm Ltd. or Fantasy Flight Games.
          Star Wars: Unlimited card names and images © Lucasfilm Ltd. & ™.
        </p>
      </footer>
    </div>
  );
}
