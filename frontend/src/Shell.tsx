import { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router'
import { listErrorDocuments } from './accounts-api'
import type { SessionUser } from './api'
import { subscribeErrorCount } from './error-count'
import {
  IconAlert,
  IconFile,
  IconInbox,
  IconLogOut,
  IconPayments,
  IconPlus,
  IconResumen,
  IconTag,
  IconUpload,
} from './Icons'
import AplicarCredito from './screens/AplicarCredito'
import AResolver from './screens/AResolver'
import Conceptos from './screens/Conceptos'
import DocumentForm from './screens/DocumentForm'
import Documento from './screens/Documento'
import MarcarPagado from './screens/MarcarPagado'
import PagoRegistrado from './screens/PagoRegistrado'
import Pagos from './screens/Pagos'
import Proveedor from './screens/Proveedor'
import RegistrarPago from './screens/RegistrarPago'
import Resumen from './screens/Resumen'
import Subidas from './screens/Subidas'
import Subir from './screens/Subir'
import SupplierForm from './screens/SupplierForm'

interface Props {
  user: SessionUser
  onSignOut: () => void
}

function userInitial(name: string): string {
  const trimmed = name.trim()
  return trimmed === '' ? '?' : trimmed[0].toUpperCase()
}

function Shell({ user, onSignOut }: Props) {
  const location = useLocation()
  const [errorCount, setErrorCount] = useState(0)
  const [refreshTick, setRefreshTick] = useState(0)
  const [accountOpen, setAccountOpen] = useState(false)

  useEffect(() => {
    return subscribeErrorCount({
      onCount: setErrorCount,
      onInvalidate: () => setRefreshTick((n) => n + 1),
    })
  }, [])

  useEffect(() => {
    let current = true
    void listErrorDocuments().then((result) => {
      if (current && result.ok) setErrorCount(result.value.summary.count)
    })
    return () => {
      current = false
    }
  }, [location.pathname, refreshTick])

  useEffect(() => {
    if (!accountOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAccountOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [accountOpen])

  const initial = userInitial(user.name)

  return (
    <div className="app-shell">
      <aside className="app-sidebar" aria-label="Navegación principal">
        <Link to="/" className="sidebar-brand">
          <span className="brand-mark small">
            <IconFile size={17} />
          </span>
          <span className="sidebar-brand-text">
            <span className="sidebar-brand-name">Facturas</span>
            <span className="sidebar-brand-sub">Cuentas de proveedores</span>
          </span>
        </Link>

        <Link to="/subir" className="sidebar-upload-cta">
          <IconPlus size={18} />
          <span>Subir documento</span>
        </Link>

        <nav className="sidebar-nav">
          <NavLink to="/" end className={({ isActive }) => (isActive ? 'sidebar-link active' : 'sidebar-link')}>
            <span className="sidebar-link-icon">
              <IconResumen size={19} />
            </span>
            <span>Resumen</span>
          </NavLink>
          <NavLink
            to="/a-resolver"
            className={({ isActive }) => (isActive ? 'sidebar-link active' : 'sidebar-link')}
          >
            <span className="sidebar-link-icon">
              <IconAlert size={19} />
            </span>
            <span>A resolver</span>
            {errorCount > 0 && <span className="sidebar-badge tabular">{errorCount}</span>}
          </NavLink>
          <NavLink to="/subidas" className={({ isActive }) => (isActive ? 'sidebar-link active' : 'sidebar-link')}>
            <span className="sidebar-link-icon">
              <IconInbox size={19} />
            </span>
            <span>Subidas</span>
          </NavLink>
          <NavLink to="/pagos" className={({ isActive }) => (isActive ? 'sidebar-link active' : 'sidebar-link')}>
            <span className="sidebar-link-icon">
              <IconPayments size={19} />
            </span>
            <span>Pagos</span>
          </NavLink>
          <NavLink to="/conceptos" className={({ isActive }) => (isActive ? 'sidebar-link active' : 'sidebar-link')}>
            <span className="sidebar-link-icon">
              <IconTag size={19} />
            </span>
            <span>Conceptos</span>
          </NavLink>
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <span className="sidebar-avatar" aria-hidden="true">
              {initial}
            </span>
            <div className="sidebar-user-meta">
              <span className="sidebar-user-name">{user.name}</span>
              <span className="sidebar-user-email">{user.email}</span>
            </div>
          </div>
          <button type="button" className="sidebar-logout" onClick={onSignOut}>
            <IconLogOut size={16} />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </aside>

      <header className="mobile-header">
        <Link to="/" className="mobile-brand">
          <span className="brand-mark small">
            <IconFile size={17} />
          </span>
          <span>Facturas</span>
        </Link>
        <button
          type="button"
          className="avatar-button"
          aria-label={`Cuenta de ${user.name}`}
          aria-expanded={accountOpen}
          onClick={() => setAccountOpen(true)}
        >
          {initial}
        </button>
      </header>

      <main className="app-main">
        <Routes>
          <Route path="/" element={<Resumen />} />
          <Route path="/proveedores/nuevo" element={<SupplierForm />} />
          <Route path="/proveedores/:id" element={<Proveedor />} />
          <Route path="/proveedores/:id/editar" element={<SupplierForm />} />
          <Route path="/proveedores/:id/cargar" element={<DocumentForm />} />
          <Route path="/proveedores/:id/aplicar-credito" element={<AplicarCredito />} />
          <Route path="/proveedores/:id/documentos/:documentId/marcar-pagado" element={<MarcarPagado />} />
          <Route path="/a-resolver" element={<AResolver />} />
          <Route path="/subir" element={<Subir />} />
          <Route path="/subidas" element={<Subidas />} />
          <Route path="/documentos/:id" element={<Documento />} />
          <Route path="/pagos" element={<Pagos />} />
          <Route path="/pagos/nuevo" element={<RegistrarPago />} />
          <Route path="/pagos/:id" element={<PagoRegistrado />} />
          <Route path="/conceptos" element={<Conceptos />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      <nav className="mobile-bottom-nav" aria-label="Menú inferior">
        <NavLink to="/" end className={({ isActive }) => (isActive ? 'mobile-nav-item active' : 'mobile-nav-item')}>
          <span className="mobile-nav-icon">
            <IconResumen size={20} />
          </span>
          <span>Resumen</span>
        </NavLink>
        <NavLink
          to="/a-resolver"
          className={({ isActive }) => (isActive ? 'mobile-nav-item active' : 'mobile-nav-item')}
        >
          <span className="mobile-nav-icon">
            <IconAlert size={20} />
            {errorCount > 0 && <span className="nav-count-badge tabular">{errorCount}</span>}
          </span>
          <span>A resolver</span>
        </NavLink>
        <NavLink
          to="/subir"
          className={({ isActive }) =>
            isActive ? 'mobile-nav-item mobile-nav-upload active' : 'mobile-nav-item mobile-nav-upload'
          }
        >
          <span className="mobile-nav-upload-circle">
            <IconUpload size={22} />
          </span>
          <span>Subir</span>
        </NavLink>
        <NavLink to="/subidas" className={({ isActive }) => (isActive ? 'mobile-nav-item active' : 'mobile-nav-item')}>
          <span className="mobile-nav-icon">
            <IconInbox size={20} />
          </span>
          <span>Subidas</span>
        </NavLink>
        <NavLink to="/pagos" className={({ isActive }) => (isActive ? 'mobile-nav-item active' : 'mobile-nav-item')}>
          <span className="mobile-nav-icon">
            <IconPayments size={20} />
          </span>
          <span>Pagos</span>
        </NavLink>
      </nav>

      {accountOpen && (
        <div
          className="sheet-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) setAccountOpen(false)
          }}
        >
          <div className="sheet" role="dialog" aria-modal="true" aria-label="Tu cuenta">
            <span className="sheet-handle" aria-hidden="true" />
            <div className="top-bar">
              <h2 className="sheet-title">Tu cuenta</h2>
              <button type="button" className="secondary compact-btn" onClick={() => setAccountOpen(false)}>
                Cerrar
              </button>
            </div>
            <div className="account-sheet-user">
              <span className="account-sheet-avatar" aria-hidden="true">
                {initial}
              </span>
              <div className="account-sheet-meta">
                <span className="account-sheet-name">{user.name}</span>
                <span className="account-sheet-email">{user.email}</span>
              </div>
            </div>
            <Link to="/conceptos" className="button secondary" onClick={() => setAccountOpen(false)}>
              <IconTag size={18} />
              <span>Conceptos</span>
            </Link>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setAccountOpen(false)
                onSignOut()
              }}
            >
              <IconLogOut size={18} />
              <span>Cerrar sesión</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default Shell
