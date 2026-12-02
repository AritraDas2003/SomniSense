import { useEffect, useState } from 'react'
import { Activity, BedDouble, ChevronDown, CircleUserRound, ClipboardCheck, Clock3, KeyRound, LayoutDashboard, LogOut, Menu, Moon, Sun, UserPlus, X } from 'lucide-react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '../../hooks/useAuth'
import { useMockApi } from '../../services/api/apiConfig'

const navigation = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/patients', label: 'Patients', icon: BedDouble },
  { to: '/patients/new', label: 'Add Patient', icon: UserPlus },
  { to: '/devices', label: 'Devices', icon: Activity },
  { to: '/sessions', label: 'Monitoring Sessions', icon: Clock3 },
  { to: '/alerts', label: 'Event Review', icon: ClipboardCheck },
]

const routeTitles = {
  '/dashboard': 'Overview',
  '/patients': 'Patients',
  '/patients/new': 'Add patient',
  '/devices': 'Devices',
  '/devices/new': 'Register device',
  '/sessions': 'Monitoring Sessions',
  '/alerts': 'Event Review',
  '/account': 'Account',
  '/staff': 'Manage Staff',
}

function getInitials(user) {
  const display = user?.name || user?.username || 'Staff'
  const parts = display.trim().split(/[\s._-]+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  }
  return display.slice(0, 2).toUpperCase()
}

export default function AppLayout() {
  const { user, signOut } = useAuth()
  const mockMode = useMockApi
  const location = useLocation()
  const navigate = useNavigate()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [theme, setTheme] = useState(() => localStorage.getItem('somnisense-theme') || 'system')
  const isAdmin = user?.role === 'ADMIN'
  const title = location.pathname.startsWith('/patients/') && location.pathname !== '/patients/new'
    ? location.pathname.endsWith('/monitoring') ? 'Patient monitoring' : 'Patient overview'
    : location.pathname.startsWith('/devices/') && location.pathname !== '/devices/new'
      ? 'Device overview'
      : location.pathname.startsWith('/sessions/')
        ? location.pathname.endsWith('/report') ? 'Session report' : 'Session details'
        : routeTitles[location.pathname] || 'SomniSense'

  async function logout() {
    try {
      await signOut()
      navigate('/login', { replace: true })
    } catch {
      toast.error('Could not confirm sign out with the server. Please try again.')
    }
  }

  const displayName = user?.name || user?.username || 'Staff user'

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const applyTheme = () => {
      const dark = theme === 'dark' || (theme === 'system' && media.matches)
      document.documentElement.classList.toggle('dark', dark)
      document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
    }

    applyTheme()
    localStorage.setItem('somnisense-theme', theme)
    media.addEventListener('change', applyTheme)
    return () => media.removeEventListener('change', applyTheme)
  }, [theme])

  useEffect(() => {
    if (!sidebarOpen && !profileOpen) return undefined

    function handleEscape(event) {
      if (event.key === 'Escape') {
        setSidebarOpen(false)
        setProfileOpen(false)
      }
    }

    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [sidebarOpen, profileOpen])

  function toggleTheme() {
    const isDark = document.documentElement.classList.contains('dark')
    setTheme(isDark ? 'light' : 'dark')
  }

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside id="app-sidebar" className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`} aria-label="Primary navigation">
        <div className="brand-lockup">
          <div className="brand-mark"><Activity size={20} strokeWidth={2.5} /></div>
          <span>somni<span className="brand-accent">sense</span></span>
          <button
            type="button"
            className="icon-button sidebar-close"
            aria-label="Close navigation"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={18} />
          </button>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          {navigation.map(({ to, label, icon: Icon }) => {
            const isActive = to === '/patients'
              ? location.pathname === '/patients'
                || (location.pathname.startsWith('/patients/') && location.pathname !== '/patients/new')
              : to === '/devices'
                ? location.pathname === '/devices' || location.pathname.startsWith('/devices/')
                : location.pathname === to

            return (
              <Link
                key={to}
                to={to}
                className={`nav-link ${isActive ? 'nav-link-active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => setSidebarOpen(false)}
              >
                <Icon size={18} strokeWidth={1.8} />
                <span>{label}</span>
              </Link>
            )
          })}
          {isAdmin && (
            <Link
              to="/staff"
              className={`nav-link ${location.pathname === '/staff' ? 'nav-link-active' : ''}`}
              aria-current={location.pathname === '/staff' ? 'page' : undefined}
              onClick={() => setSidebarOpen(false)}
            >
              <CircleUserRound size={18} strokeWidth={1.8} />
              <span>Manage Staff</span>
            </Link>
          )}
        </nav>
        <div className="sidebar-bottom">
          <div className="environment-card">
            <span className="environment-dot" />
            <div><strong>{mockMode ? 'Demo workspace' : 'Workspace'}</strong><small>{mockMode ? 'Mock API connected' : 'Spring Boot API'}</small></div>
          </div>
          <button type="button" className="nav-link logout-link" onClick={logout}>
            <LogOut size={18} strokeWidth={1.8} /><span>Sign out</span>
          </button>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <button
            type="button"
            className="icon-button mobile-menu"
            aria-label="Open navigation"
            aria-expanded={sidebarOpen}
            aria-controls="app-sidebar"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu size={20} />
          </button>
          <div className="topbar-context">
            <span className="topbar-overline">SOMNISENSE <span>/</span> MONITORING CONSOLE</span>
            <strong>{title}</strong>
          </div>
          <div className="topbar-actions">
            {mockMode && <span className="mock-pill"><span /> MOCK DATA</span>}
            <button className="icon-button theme-toggle" type="button" aria-label="Toggle color theme" onClick={toggleTheme}>
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <div className="profile-wrap">
              <button
                type="button"
                className="profile-button"
                aria-expanded={profileOpen}
                aria-haspopup="menu"
                aria-controls={profileOpen ? 'profile-menu' : undefined}
                onClick={() => setProfileOpen((open) => !open)}
              >
                <span className="avatar">{getInitials(user)}</span>
                <span className="profile-copy"><strong>{displayName}</strong><small>{user?.role}</small></span>
                <ChevronDown size={15} />
              </button>
              {profileOpen && (
                <div id="profile-menu" className="profile-menu" role="menu" aria-label="Account options">
                  <div className="profile-menu-user" role="none">
                    <CircleUserRound size={17} />
                    <span>{user?.isMock ? 'Signed in with mock auth' : (user?.email || 'Signed in as staff')}</span>
                  </div>
                  <Link to="/account" role="menuitem" className="profile-menu-link" onClick={() => setProfileOpen(false)}><KeyRound size={16} /> Account &amp; password</Link>
                  <button type="button" role="menuitem" onClick={logout}><LogOut size={16} /> Sign out</button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="page-content"><Outlet /></main>
      </div>
    </div>
  )
}
