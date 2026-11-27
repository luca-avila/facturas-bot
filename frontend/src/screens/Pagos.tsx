import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { listPayments, listSuppliers, type ApiResult, type PaymentList, type SupplierList } from '../accounts-api'
import { formatMoney } from '../format'
import { IconChevronRight, IconPayments, IconPlus } from '../Icons'
import { paymentSummaryLine } from './payment-lines'

interface Loaded {
  key: string
  result: ApiResult<PaymentList>
}

/** *Pagos* (7a): every payment, newest first, filtered by supplier. */
function Pagos() {
  const [params, setParams] = useSearchParams()
  const supplierId = params.get('proveedor')
  const [suppliers, setSuppliers] = useState<ApiResult<SupplierList> | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const key = `${supplierId ?? ''}\n${attempt}`

  useEffect(() => {
    let current = true
    void listSuppliers({ q: '', sort: 'name' }).then((result) => {
      if (current) setSuppliers(result)
    })
    return () => {
      current = false
    }
  }, [])

  useEffect(() => {
    // Only the latest response is applied.
    let current = true
    void listPayments({ supplierId }).then((result) => {
      if (current) setLoaded({ key, result })
    })
    return () => {
      current = false
    }
  }, [supplierId, key])

  const result = loaded?.key === key ? loaded.result : null
  const newPath = supplierId === null ? '/pagos/nuevo' : `/pagos/nuevo?proveedor=${encodeURIComponent(supplierId)}`

  return (
    <section className="screen">
      <div className="page-header">
        <h1>Pagos</h1>
        <Link className="button compact" to={newPath}>
          <IconPlus size={16} />
          <span>Registrar pago</span>
        </Link>
      </div>

      <div className="toolbar">
        <select
          aria-label="Proveedor"
          value={supplierId ?? ''}
          onChange={(event) =>
            setParams(event.target.value === '' ? {} : { proveedor: event.target.value }, { replace: true })
          }
        >
          <option value="">Todos los proveedores</option>
          {suppliers?.ok &&
            suppliers.value.suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
        </select>
      </div>

      {result === null && <p className="muted">Cargando…</p>}

      {result !== null && !result.ok && (
        <div className="empty-card">
          <p className="empty-title">No pudimos cargar los pagos.</p>
          <p className="muted">Revisá la conexión.</p>
          <button type="button" className="secondary compact-btn" onClick={() => setAttempt((n) => n + 1)}>
            Reintentar
          </button>
        </div>
      )}

      {result?.ok && result.value.payments.length === 0 && (
        <div className="empty-card">
          <span className="empty-icon">
            <IconPayments size={22} />
          </span>
          <p className="empty-title">{supplierId === null ? 'Todavía no hay pagos.' : 'Este proveedor no tiene pagos.'}</p>
          <Link className="button compact" to={newPath}>
            + Registrar pago
          </Link>
        </div>
      )}

      {result?.ok && result.value.payments.length > 0 && (
        <div className="surface-card">
          <ul className="list">
            {result.value.payments.map((payment) => (
              <li key={payment.id}>
                <Link className="row" to={`/pagos/${payment.id}`}>
                  <span className="row-main">
                    <span className="row-title">{payment.supplierName}</span>
                    <span className="row-amount" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span>{formatMoney(payment.amount)}</span>
                      <IconChevronRight size={16} style={{ color: 'var(--subtle)' }} />
                    </span>
                  </span>
                  <span className="row-detail">
                    {paymentSummaryLine(payment)} · por {payment.createdByName}
                  </span>
                  {payment.status === 'available' && (
                    <span className="row-actions">
                      <span className="badge available">Sin aplicar {formatMoney(payment.unapplied)}</span>
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

export default Pagos
