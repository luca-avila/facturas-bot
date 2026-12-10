import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import {
  deleteDocument,
  getSupplier,
  type AccountDocument,
  type ApiResult,
  type SupplierAccount,
} from '../accounts-api'
import { documentTitle, formatCredit, formatCuit, formatDate, formatDueIn, formatMoney } from '../format'
import { IconArrowLeft, IconChevronRight } from '../Icons'
import { DOCUMENT_STATUS_LABELS, PAYMENT_FILTER_LABELS, REVIEW_STATUS_LABELS, UNAVAILABLE_MESSAGE } from '../labels'
import { matchesFilter, PAYMENT_FILTERS, type PaymentFilter } from '../payment-filter'
import { messagesByField } from './form-errors'
import { paymentSummaryLine } from './payment-lines'
import { resumenPath } from './resumen-search'

interface Loaded {
  id: string
  result: ApiResult<SupplierAccount>
}

function Proveedor() {
  const { id = '' } = useParams()
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [confirmDiscardId, setConfirmDiscardId] = useState<string | null>(null)
  const [busyDiscardId, setBusyDiscardId] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [filter, setFilter] = useState<PaymentFilter>('with_balance')

  useEffect(() => {
    let current = true
    void getSupplier(id).then((result) => {
      if (current) setLoaded({ id, result })
    })
    return () => {
      current = false
    }
  }, [id, attempt])

  async function discard(doc: AccountDocument) {
    setBusyDiscardId(doc.id)
    const result = await deleteDocument(doc.id)
    setBusyDiscardId(null)
    setConfirmDiscardId(null)
    if (result.ok || result.error === 'not_found') {
      setDeleteError(null)
      setAttempt((n) => n + 1)
    } else if (result.error === 'rejected' && result.fieldErrors.length > 0) {
      setDeleteError(Object.values(messagesByField(result.fieldErrors)).join(' '))
    } else if (result.error !== 'unauthorized') {
      setDeleteError(result.error === 'unavailable' ? UNAVAILABLE_MESSAGE : 'No se pudo descartar el documento.')
    }
  }

  // While reloading after a change, the previous figures stay on screen.
  const result = loaded?.id === id ? loaded.result : null
  const back = (
    <Link className="back" to={resumenPath()}>
      <IconArrowLeft size={16} />
      <span>Resumen</span>
    </Link>
  )

  if (result === null) {
    return (
      <section className="screen">
        <div className="top-bar">{back}</div>
        <p className="muted">Cargando…</p>
      </section>
    )
  }

  if (!result.ok) {
    return (
      <section className="screen">
        <div className="top-bar">{back}</div>
        {result.error === 'not_found' ? (
          <div className="empty-card">
            <p className="empty-title">No encontramos este proveedor.</p>
          </div>
        ) : (
          <div className="empty-card">
            <p className="empty-title">No pudimos cargar el proveedor.</p>
            <p className="muted">Revisá la conexión.</p>
            <button type="button" className="secondary compact-btn" onClick={() => setAttempt((n) => n + 1)}>
              Reintentar
            </button>
          </div>
        )}
      </section>
    )
  }

  const supplier = result.value
  const editPath = `/proveedores/${supplier.id}/editar`
  const loadPath = `/proveedores/${supplier.id}/cargar`
  const payPath = `/pagos/nuevo?proveedor=${encodeURIComponent(supplier.id)}`
  const shown = supplier.documents.filter((doc) => matchesFilter(filter, doc.status))
  const hiddenPaid =
    filter === 'with_balance' ? supplier.documents.filter((doc) => matchesFilter('paid', doc.status)).length : 0

  const distinctLegalName =
    supplier.legalName !== null &&
    supplier.legalName.trim().toLowerCase() !== supplier.name.trim().toLowerCase()
      ? supplier.legalName
      : null

  return (
    <section className="screen">
      <div className="top-bar">
        {back}
        <Link className="button secondary compact" to={editPath}>
          Editar proveedor
        </Link>
      </div>

      <div className="supplier-header">
        <div className="supplier-meta">
          <h1>{supplier.name}</h1>
          <div className="supplier-meta-line">
            {distinctLegalName !== null && <span>{distinctLegalName}</span>}
            {distinctLegalName !== null && <span aria-hidden="true">·</span>}
            {supplier.cuit === null ? (
              <span>Proveedor informal</span>
            ) : (
              <span className="mono">CUIT {formatCuit(supplier.cuit)}</span>
            )}
          </div>
          <div className="supplier-meta-line">
            {supplier.concept !== null ? (
              <span className="badge concept">{supplier.concept.name}</span>
            ) : (
              <span className="muted">
                Sin concepto · <Link to={editPath}>Asignar</Link>
              </span>
            )}
          </div>
          <div className="supplier-meta-line">
            {supplier.paymentTermDays === null ? (
              <span className="term-pill missing">
                Plazo de pago: sin definir · <Link to={editPath}>Definir plazo</Link>
              </span>
            ) : (
              <span className="term-pill">
                Plazo de pago: <strong>{supplier.paymentTermDays}</strong>{' '}
                {supplier.paymentTermDays === 1 ? 'día' : 'días'} · <Link to={editPath}>Cambiar</Link>
              </span>
            )}
          </div>
          {supplier.notes !== null && <p className="muted">Notas: {supplier.notes}</p>}
        </div>

        <div className="supplier-actions">
          <Link className="button compact" to={payPath}>
            Registrar pago
          </Link>
          <Link className="button secondary compact" to={loadPath}>
            Cargar documento
          </Link>
        </div>
      </div>

      <dl className="kpi-grid">
        <div className="kpi-card">
          <dt>Sin vencer</dt>
          <dd>{formatMoney(supplier.notDue)}</dd>
        </div>
        <div className={supplier.overdue !== '0.00' ? 'kpi-card kpi-danger' : 'kpi-card'}>
          <dt>Vencido</dt>
          <dd>{formatMoney(supplier.overdue)}</dd>
        </div>
        <div className={supplier.credit !== '0.00' ? 'kpi-card kpi-credit' : 'kpi-card'}>
          <dt>Crédito a favor</dt>
          <dd>
            <span>{formatCredit(supplier.credit)}</span>
            {supplier.credit !== '0.00' && (
              <Link className="kpi-pill-link" to={`/proveedores/${supplier.id}/aplicar-credito`}>
                Aplicar
              </Link>
            )}
          </dd>
        </div>
        <div className="kpi-card kpi-total">
          <dt>Total</dt>
          <dd>{formatMoney(supplier.balance)}</dd>
        </div>
      </dl>

      <h2>Documentos ({supplier.documents.length})</h2>
      {deleteError !== null && (
        <p role="alert" className="error-banner">
          {deleteError}
        </p>
      )}

      {supplier.documents.length === 0 ? (
        <div className="empty-card">
          <p className="empty-title">Todavía no hay documentos de este proveedor.</p>
          <p className="muted">
            Si le debían plata antes de usar la app, cargá el saldo de la planilla como Saldo inicial.
          </p>
          <Link className="button secondary compact" to={`${loadPath}?tipo=saldo-inicial`}>
            Cargar saldo inicial
          </Link>
        </div>
      ) : (
        <>
          <div className="chips" role="group" aria-label="Filtrar por estado de pago">
            {PAYMENT_FILTERS.map((option) => (
              <button
                key={option}
                type="button"
                className={option === filter ? 'chip selected' : 'chip'}
                aria-pressed={option === filter}
                onClick={() => setFilter(option)}
              >
                {PAYMENT_FILTER_LABELS[option]}
              </button>
            ))}
          </div>

          {shown.length === 0 ? (
            <div className="empty-card">
              <p className="muted">No hay documentos en este filtro.</p>
              {hiddenPaid > 0 && (
                <button type="button" className="secondary compact-btn" onClick={() => setFilter('paid')}>
                  Ver {hiddenPaid} {hiddenPaid === 1 ? 'pagado' : 'pagados'}
                </button>
              )}
            </div>
          ) : (
            <div className="surface-card">
              <ul className="list">
                {shown.map((doc) => {
                  const locked = doc.status === 'paid' || doc.status === 'applied' || doc.partial
                  const isConfirmingDiscard = !locked && confirmDiscardId === doc.id
                  const isDiscarding = busyDiscardId === doc.id
                  return (
                    <li key={doc.id} className="row">
                      <span className="row-main">
                        <Link className="row-title" to={`/documentos/${doc.id}`}>
                          {documentTitle(doc)}
                        </Link>
                        <span className="row-amount">
                          {doc.type === 'credit_note' ? formatCredit(doc.total) : formatMoney(doc.total)}
                        </span>
                      </span>
                      <span className={doc.status === 'overdue' ? 'row-detail overdue' : 'row-detail'}>
                        {documentDetail(doc)}
                      </span>
                      {doc.partial && (
                        <span className="row-detail">
                          {doc.type === 'credit_note' ? '' : 'Pago parcial · '}quedan {formatMoney(doc.remaining)}
                        </span>
                      )}
                      <span className="row-actions">
                        <span className={`badge ${doc.status}`}>{DOCUMENT_STATUS_LABELS[doc.status]}</span>
                        {doc.reviewStatus === 'unreviewed' && (
                          <span className="badge review-unreviewed">{REVIEW_STATUS_LABELS.unreviewed}</span>
                        )}
                        {(doc.status === 'pending' || doc.status === 'overdue') && (
                          <Link
                            className="row-link"
                            to={`/proveedores/${supplier.id}/documentos/${doc.id}/marcar-pagado`}
                          >
                            Marcar como pagado
                          </Link>
                        )}
                        {!locked && !isConfirmingDiscard && (
                          <button
                            type="button"
                            className="link danger-link row-action-end"
                            disabled={busyDiscardId !== null}
                            onClick={() => setConfirmDiscardId(doc.id)}
                          >
                            Descartar
                          </button>
                        )}
                      </span>
                      {isConfirmingDiscard && (
                        <div className="inline-panel" style={{ margin: '6px 0 0' }}>
                          <p className="muted">
                            ¿Descartar {documentTitle(doc)}? Deja de contar en el saldo del proveedor.
                          </p>
                          <div className="resolver-actions">
                            <button
                              type="button"
                              className="compact-btn"
                              disabled={isDiscarding}
                              onClick={() => void discard(doc)}
                            >
                              {isDiscarding ? 'Descartando…' : 'Confirmar descarte'}
                            </button>
                            <button
                              type="button"
                              className="secondary compact-btn"
                              disabled={isDiscarding}
                              onClick={() => setConfirmDiscardId(null)}
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          {shown.length > 0 && hiddenPaid > 0 && (
            <div>
              <button type="button" className="link" onClick={() => setFilter('paid')}>
                Ver {hiddenPaid} {hiddenPaid === 1 ? 'pagado' : 'pagados'}
              </button>
            </div>
          )}
        </>
      )}

      <h2>Pagos ({supplier.payments.length})</h2>
      {supplier.payments.length === 0 ? (
        <div className="empty-card">
          <p className="muted">Todavía no hay pagos de este proveedor.</p>
        </div>
      ) : (
        <div className="surface-card">
          <ul className="list">
            {supplier.payments.map((payment) => (
              <li key={payment.id}>
                <Link className="row" to={`/pagos/${payment.id}`}>
                  <span className="row-main">
                    <span className="row-title">{paymentSummaryLine(payment)}</span>
                    <span className="row-amount" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span>{formatMoney(payment.amount)}</span>
                      <IconChevronRight size={16} style={{ color: 'var(--subtle)' }} />
                    </span>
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

function documentDetail(doc: AccountDocument): string {
  if (doc.type === 'credit_note') return `Emitida ${formatDate(doc.issueDate)}`
  if (doc.dueDate === null || doc.daysToDue === null) return 'Sin vencimiento'
  if (doc.status === 'paid') return `Vence ${formatDate(doc.dueDate)}`
  return `Vence ${formatDate(doc.dueDate)} · ${formatDueIn(doc.daysToDue)}`
}

export default Proveedor
