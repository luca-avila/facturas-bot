import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { listSuppliers, type ApiResult, type SupplierList, type SupplierListRow, type SupplierSort } from '../accounts-api'
import { errorBanner, formatCredit, formatMoney } from '../format'
import { publishErrorCount } from '../error-count'
import { IconPlus, IconSearch } from '../Icons'
import { SUPPLIER_SORT_LABELS } from '../labels'
import { rememberResumenSearch } from './resumen-search'

const SORTS = Object.keys(SUPPLIER_SORT_LABELS) as SupplierSort[]

function readSort(value: string | null): SupplierSort {
  return SORTS.find((sort) => sort === value) ?? 'overdue'
}

function isSettled(row: SupplierListRow): boolean {
  return row.overdue === '0.00' && row.notDue === '0.00' && row.credit === '0.00'
}

/** The second line of a row on mobile: what's overdue, not due and in credit, or "Al día". */
function rowDetail(row: SupplierListRow): string {
  if (isSettled(row)) return 'Al día'
  const parts = [`Vencido ${formatMoney(row.overdue)}`, `Sin vencer ${formatMoney(row.notDue)}`]
  if (row.credit !== '0.00') parts.push(`Crédito ${formatCredit(row.credit)}`)
  return parts.join(' · ')
}

interface Loaded {
  key: string
  result: ApiResult<SupplierList>
}

function Resumen() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const sort = readSort(params.get('orden'))
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const key = `${q}\n${sort}\n${attempt}`

  useEffect(() => {
    rememberResumenSearch(params.toString())
  }, [params])

  useEffect(() => {
    // Only the latest response is applied.
    let current = true
    void listSuppliers({ q, sort }).then((result) => {
      if (!current) return
      setLoaded({ key, result })
      if (result.ok) publishErrorCount(result.value.errors.count)
    })
    return () => {
      current = false
    }
  }, [q, sort, key])

  // From the latest params, so a quick second change doesn't undo the first.
  function update(next: { q?: string; orden?: SupplierSort }) {
    setParams(
      (prev) => {
        const search = new URLSearchParams()
        const nextQ = next.q ?? prev.get('q') ?? ''
        if (nextQ !== '') search.set('q', nextQ)
        search.set('orden', next.orden ?? readSort(prev.get('orden')))
        return search
      },
      { replace: true },
    )
  }

  const result = loaded?.key === key ? loaded.result : null

  return (
    <section className="screen">
      <div className="page-header">
        <h1>Resumen</h1>
        <Link className="button compact" to="/proveedores/nuevo">
          <IconPlus size={16} />
          <span>Proveedor nuevo</span>
        </Link>
      </div>

      {result?.ok && result.value.errors.count > 0 && <ErrorCallout summary={result.value.errors} />}

      {result?.ok && <SummaryCard totals={result.value.totals} />}

      <div className="toolbar">
        <div className="search-box">
          <span className="search-box-icon">
            <IconSearch size={17} />
          </span>
          <input
            type="search"
            placeholder="Buscar proveedor"
            aria-label="Buscar proveedor"
            value={q}
            onChange={(event) => update({ q: event.target.value })}
          />
        </div>
        <select aria-label="Ordenar" value={sort} onChange={(event) => update({ orden: readSort(event.target.value) })}>
          {SORTS.map((option) => (
            <option key={option} value={option}>
              {SUPPLIER_SORT_LABELS[option]}
            </option>
          ))}
        </select>
      </div>

      {result === null && (
        <div className="surface-card" aria-busy="true">
          <span className="visually-hidden">Cargando…</span>
          <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="skeleton" style={{ height: 22, width: '48%' }} />
            <div className="skeleton" style={{ height: 16, width: '72%' }} />
            <div className="skeleton" style={{ height: 22, width: '40%', marginTop: 8 }} />
            <div className="skeleton" style={{ height: 16, width: '64%' }} />
          </div>
        </div>
      )}

      {result !== null && !result.ok && (
        <div className="empty-card">
          <p className="empty-title">No pudimos cargar el resumen.</p>
          <p className="muted">Revisá la conexión.</p>
          <button type="button" className="secondary compact-btn" onClick={() => setAttempt((n) => n + 1)}>
            Reintentar
          </button>
        </div>
      )}

      {result?.ok && result.value.suppliers.length === 0 && (
        <div className="empty-card">
          {q.trim() === '' ? (
            <>
              <p className="empty-title">Todavía no hay proveedores.</p>
              <p className="muted">Agregá el primero o subí una factura para empezar.</p>
              <Link className="button compact" to="/proveedores/nuevo">
                + Proveedor nuevo
              </Link>
            </>
          ) : (
            <>
              <p className="empty-title">No hay proveedores que coincidan con “{q}”.</p>
              <p className="muted">Buscá por el nombre que usan ustedes o por la razón social.</p>
            </>
          )}
        </div>
      )}

      {result?.ok && result.value.suppliers.length > 0 && (
        <div className="surface-card ledger-card">
          <div className="ledger-head resumen-head" aria-hidden="true">
            <span>Proveedor</span>
            <span>Sin vencer</span>
            <span>Vencido</span>
            <span>Crédito</span>
            <span>Total</span>
          </div>
          <ul className="list">
            {result.value.suppliers.map((row) => {
              const settled = isSettled(row)
              return (
                <li key={row.id}>
                  <Link className="row resumen-row" to={`/proveedores/${row.id}`}>
                    <span className="row-main">
                      <span className="resumen-name-wrap">
                        <span className="row-title">{row.name}</span>
                        {settled && <span className="badge paid">Al día</span>}
                      </span>
                      <span className="row-amount resumen-mobile-only">{formatMoney(row.balance)}</span>
                    </span>
                    {!settled && <span className="row-detail resumen-mobile-only">{rowDetail(row)}</span>}

                    <span className="resumen-cols">
                      <span className="resumen-cell">{formatMoney(row.notDue)}</span>
                      <span className={row.overdue !== '0.00' ? 'resumen-cell overdue' : 'resumen-cell'}>
                        {formatMoney(row.overdue)}
                      </span>
                      <span className={row.credit !== '0.00' ? 'resumen-cell credit' : 'resumen-cell'}>
                        {formatCredit(row.credit)}
                      </span>
                      <span className="resumen-cell strong">{formatMoney(row.balance)}</span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}

function ErrorCallout({ summary }: { summary: SupplierList['errors'] }) {
  const { title, detail } = errorBanner(summary)
  return (
    <div className="error-callout">
      <div className="error-callout-row">
        <div>
          <p className="error-callout-title">
            <span className="error-callout-dot" aria-hidden="true" />
            <span>{title}</span>
          </p>
          <p className="muted">{detail}</p>
        </div>
        <Link className="button secondary compact" to="/a-resolver">
          Ver A resolver →
        </Link>
      </div>
    </div>
  )
}

function SummaryCard({ totals }: { totals: SupplierList['totals'] }) {
  return (
    <div className="summary-hero">
      <div className="summary-hero-top">
        <p className="summary-label">Total a pagar</p>
        <p className="summary-total">{formatMoney(totals.balance)}</p>
      </div>
      <dl className="summary-hero-grid">
        <div>
          <dt>
            {totals.overdue !== '0.00' && <span className="dot-overdue" aria-hidden="true" />}
            <span>Vencido</span>
          </dt>
          <dd className={totals.overdue !== '0.00' ? 'is-overdue' : undefined}>{formatMoney(totals.overdue)}</dd>
        </div>
        <div>
          <dt>Sin vencer</dt>
          <dd>{formatMoney(totals.notDue)}</dd>
        </div>
        <div>
          <dt>Crédito</dt>
          <dd className={totals.credit !== '0.00' ? 'is-credit' : undefined}>{formatCredit(totals.credit)}</dd>
        </div>
      </dl>
    </div>
  )
}

export default Resumen
