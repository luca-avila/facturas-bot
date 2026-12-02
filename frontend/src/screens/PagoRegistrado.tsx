import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { getPayment, type ApiResult, type PaymentDetail } from '../accounts-api'
import { documentTitle, formatMoney } from '../format'
import { IconArrowLeft, IconCheckCircle } from '../Icons'
import { DOCUMENT_STATUS_LABELS } from '../labels'
import { paymentLine } from './payment-lines'

interface Loaded {
  key: string
  result: ApiResult<PaymentDetail>
}

/** *Pago registrado* (7f): what the payment applied, and how each document is now. */
function PagoRegistrado() {
  const { id = '' } = useParams()
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const key = `${id}\n${attempt}`

  useEffect(() => {
    let current = true
    void getPayment(id).then((result) => {
      if (current) setLoaded({ key, result })
    })
    return () => {
      current = false
    }
  }, [id, key])

  const result = loaded?.key === key ? loaded.result : null
  if (result === null) {
    return (
      <section className="screen screen-narrow">
        <p className="muted">Cargando…</p>
      </section>
    )
  }
  if (!result.ok) {
    return (
      <section className="screen screen-narrow">
        <div className="top-bar">
          <Link className="back" to="/pagos">
            <IconArrowLeft size={16} />
            <span>Pagos</span>
          </Link>
        </div>
        {result.error === 'not_found' ? (
          <div className="empty-card">
            <p className="empty-title">No encontramos este pago.</p>
          </div>
        ) : (
          <div className="empty-card">
            <p className="empty-title">No pudimos cargar el pago.</p>
            <p className="muted">Revisá la conexión.</p>
            <button type="button" className="secondary compact-btn" onClick={() => setAttempt((n) => n + 1)}>
              Reintentar
            </button>
          </div>
        )}
      </section>
    )
  }

  const payment = result.value
  const supplierPath = `/proveedores/${payment.supplierId}`
  return (
    <section className="screen screen-narrow">
      <div className="top-bar">
        <Link className="back" to={supplierPath}>
          <IconArrowLeft size={16} />
          <span>{payment.supplierName}</span>
        </Link>
        <Link className="back" to="/pagos">
          Pagos
        </Link>
      </div>

      <div className="receipt-card">
        <span className="receipt-status">
          <IconCheckCircle size={15} />
          <span>Pago registrado</span>
        </span>
        <h1>{payment.supplierName}</h1>
        <p className="muted">{paymentLine(payment)}</p>
        <p className="summary-total on-light">{formatMoney(payment.amount)}</p>
        {payment.notes !== null && <p className="muted">Notas: {payment.notes}</p>}

        <dl className="figures" style={{ paddingTop: 12, borderTop: '1px solid var(--border)' }}>
          <div>
            <dt>Aplicado</dt>
            <dd>{formatMoney(payment.applied)}</dd>
          </div>
          <div>
            <dt>Sin aplicar</dt>
            <dd>{formatMoney(payment.unapplied)}</dd>
          </div>
        </dl>
      </div>

      {payment.applications.length > 0 && (
        <>
          <h2 className="section-label">Documentos cubiertos</h2>
          <div className="surface-card">
            <ul className="list">
              {payment.applications.map((application) => (
                <li key={application.documentId} className="row">
                  <span className="row-main">
                    <Link className="row-title" to={`/documentos/${application.documentId}`}>
                      {documentTitle(application)}
                    </Link>
                    <span className={`badge ${application.status}`}>{DOCUMENT_STATUS_LABELS[application.status]}</span>
                  </span>
                  <span className="row-detail tabular">aplicado {formatMoney(application.amount)}</span>
                  {application.partial && (
                    <span className="row-detail tabular">Pago parcial · quedan {formatMoney(application.remaining)}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </>
      )}

      <Link className="button" to={supplierPath}>
        Volver al proveedor
      </Link>
    </section>
  )
}

export default PagoRegistrado
