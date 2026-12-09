import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { listUploads, type ApiResult, type UploadList, type UploadRow, type UploadScope } from '../accounts-api'
import { documentTitle, formatCredit, formatMoney, formatPageCount } from '../format'
import { invalidateErrorCount } from '../error-count'
import { IconInbox, IconPlus } from '../Icons'
import { REVIEW_STATUS_LABELS, UPLOAD_SCOPE_LABELS } from '../labels'
import { groupByDay } from './subidas-groups'

const POLL_MS = 3000

interface Loaded {
  key: string
  result: ApiResult<UploadList>
}

const SCOPES: readonly UploadScope[] = ['mine', 'all']

function rowTitle(row: UploadRow): string {
  if (row.reviewStatus === 'processing') return 'Leyendo el documento…'
  if (row.type === null) return 'Documento sin datos'
  return documentTitle({ type: row.type, letter: row.letter, number: row.number })
}

function rowDetail(row: UploadRow): string {
  if (row.reviewStatus === 'processing') return `${formatPageCount(row.pageCount)} · ${row.uploadedTime}`
  const amount =
    row.total === null ? null : row.type === 'credit_note' ? formatCredit(row.total) : formatMoney(row.total)
  const parts = [row.supplierName, amount, row.uploadedTime]
  return parts.filter((part) => part !== null).join(' · ')
}

/** *Subidas* (4g): what was uploaded in the last 7 days, and what's still being read. */
function Subidas() {
  const [params, setParams] = useSearchParams()
  const scope: UploadScope = params.get('ver') === 'todas' ? 'all' : 'mine'
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const key = `${scope}\n${attempt}`

  useEffect(() => {
    // Only the latest response is applied.
    let current = true
    void listUploads(scope).then((result) => {
      if (!current) return
      setLoaded((prev) => {
        if (prev?.result.ok && result.ok) {
          const prevProcessing = prev.result.value.uploads.filter((row) => row.reviewStatus === 'processing').length
          const nextProcessing = result.value.uploads.filter((row) => row.reviewStatus === 'processing').length
          if (prevProcessing > nextProcessing) invalidateErrorCount()
        }
        return { key, result }
      })
    })
    return () => {
      current = false
    }
  }, [scope, key])

  const result = loaded?.key === key ? loaded.result : null
  const processing = result?.ok === true && result.value.uploads.some((row) => row.reviewStatus === 'processing')

  useEffect(() => {
    if (!processing) return
    const timer = setTimeout(() => setAttempt((n) => n + 1), POLL_MS)
    return () => clearTimeout(timer)
  }, [processing, loaded])

  return (
    <section className="screen">
      <div className="page-header">
        <h1>Subidas</h1>
        <Link className="button compact" to="/subir">
          <IconPlus size={16} />
          <span>Subir</span>
        </Link>
      </div>

      <div className="chips" role="group" aria-label="Mostrar subidas">
        {SCOPES.map((option) => (
          <button
            key={option}
            type="button"
            className={option === scope ? 'chip selected' : 'chip'}
            aria-pressed={option === scope}
            onClick={() => setParams(option === 'all' ? { ver: 'todas' } : {}, { replace: true })}
          >
            {UPLOAD_SCOPE_LABELS[option]}
          </button>
        ))}
      </div>

      {result === null && <p className="muted">Cargando…</p>}

      {result !== null && !result.ok && (
        <div className="empty-card">
          <p className="empty-title">No pudimos cargar las subidas.</p>
          <p className="muted">Revisá la conexión.</p>
          <button type="button" className="secondary compact-btn" onClick={() => setAttempt((n) => n + 1)}>
            Reintentar
          </button>
        </div>
      )}

      {result?.ok && result.value.uploads.length === 0 && (
        <div className="empty-card">
          <span className="empty-icon">
            <IconInbox size={22} />
          </span>
          <p className="empty-title">
            {scope === 'mine' ? 'No subiste nada en los últimos 7 días.' : 'No se subió nada en los últimos 7 días.'}
          </p>
          <Link className="button compact" to="/subir">
            + Subir documento
          </Link>
        </div>
      )}

      {result?.ok &&
        groupByDay(result.value.uploads).map((group) => (
          <div key={group.label} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h2 className="section-label">{group.label}</h2>
            <div className="surface-card">
              <ul className="list">
                {group.rows.map((row) => (
                  <li key={row.id}>
                    <Link className="row" to={`/documentos/${row.id}`}>
                      <span className="row-main">
                        <span className="row-title">{rowTitle(row)}</span>
                        <span className={`badge review-${row.reviewStatus}`}>
                          {REVIEW_STATUS_LABELS[row.reviewStatus]}
                        </span>
                      </span>
                      <span className="row-detail">{rowDetail(row)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ))}
    </section>
  )
}

export default Subidas
