import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { Bot, FolderGit2, LayoutDashboard, Menu, PanelLeft, Settings } from 'lucide-react'
import { useHealth } from '../lib/health'
import { IngestTray } from './IngestTray'
import { cx } from './ui'

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/repositories', label: 'Repositories', icon: FolderGit2 },
  { to: '/assistant', label: 'AI Assistant', icon: Bot },
  { to: '/settings', label: 'Settings', icon: Settings },
]

export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="8" fill="var(--accent)" />
      <path d="M11 23V9h6a4.5 4.5 0 0 1 0 9h-6m6.5 0 4.5 5" fill="none" stroke="var(--accent-fg)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function Layout() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('rp.sidebar') === 'collapsed')
  const [mobileOpen, setMobileOpen] = useState(false)
  const { health } = useHealth()
  const location = useLocation()

  useEffect(() => setMobileOpen(false), [location.pathname])

  const toggle = () => {
    setCollapsed((c) => {
      localStorage.setItem('rp.sidebar', c ? 'expanded' : 'collapsed')
      return !c
    })
  }

  const dot = health.state === 'online' ? 'bg-emerald-500' : health.state === 'offline' ? 'bg-red-500' : 'bg-amber-500 animate-pulse'
  const statusText = health.state === 'online' ? 'Backend connected' : health.state === 'offline' ? 'Backend offline' : 'Connecting…'

  const sidebar = (isMobile: boolean) => {
    const narrow = collapsed && !isMobile
    return (
      <div className="flex h-full flex-col">
        <div className={cx('flex h-12 items-center gap-2 px-3', narrow && 'justify-center px-0')}>
          <Logo className="size-6 shrink-0" />
          {!narrow && <span className="text-[14px] font-semibold tracking-tight">Repo-Pilot</span>}
          {!isMobile && !narrow && (
            <button onClick={toggle} aria-label="Collapse sidebar" title="Collapse sidebar" className="ml-auto rounded p-1 text-subtle hover:bg-hover hover:text-fg">
              <PanelLeft className="size-4" />
            </button>
          )}
        </div>
        <nav className="mt-2 flex-1 space-y-0.5 px-2">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              title={narrow ? label : undefined}
              className={({ isActive }) =>
                cx(
                  'flex h-8 items-center gap-2.5 rounded-md px-2 text-[13px] transition-colors',
                  narrow && 'justify-center px-0',
                  isActive ? 'bg-hover text-fg' : 'text-muted hover:bg-hover/60 hover:text-fg',
                )
              }
            >
              <Icon className="size-4 shrink-0" />
              {!narrow && label}
            </NavLink>
          ))}
        </nav>
        <div className={cx('border-t border-line p-2', narrow && 'flex flex-col items-center gap-1')}>
          {narrow && (
            <button onClick={toggle} aria-label="Expand sidebar" title="Expand sidebar" className="rounded p-2 text-subtle hover:bg-hover hover:text-fg">
              <PanelLeft className="size-4" />
            </button>
          )}
          <NavLink to="/settings" title={statusText} className={cx('flex h-8 items-center gap-2 rounded-md px-2 text-xs text-muted hover:bg-hover', narrow && 'justify-center')}>
            <span className={cx('size-2 shrink-0 rounded-full', dot)} />
            {!narrow && <span className="truncate">{statusText}</span>}
            {!narrow && health.latencyMs != null && health.state === 'online' && <span className="ml-auto font-mono text-[10px] text-subtle">{health.latencyMs}ms</span>}
          </NavLink>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full">
      <aside className={cx('hidden shrink-0 border-r border-line bg-panel transition-[width] duration-150 md:block', collapsed ? 'w-14' : 'w-56')}>
        {sidebar(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 bg-black/50 md:hidden" onClick={() => setMobileOpen(false)}>
          <aside className="animate-in h-full w-64 border-r border-line bg-panel" onClick={(e) => e.stopPropagation()}>
            {sidebar(true)}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 items-center gap-2 border-b border-line px-3 md:hidden">
          <button onClick={() => setMobileOpen(true)} aria-label="Open menu" className="rounded p-1.5 text-muted hover:bg-hover"><Menu className="size-4" /></button>
          <Logo className="size-5" />
          <span className="text-sm font-semibold">Repo-Pilot</span>
          <span className={cx('ml-auto size-2 rounded-full', dot)} title={statusText} />
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
      <IngestTray />
    </div>
  )
}
