import { useEffect, useId, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import {
  createConcept,
  deleteConcept,
  listConcepts,
  updateConcept,
  type ApiResult,
  type ConceptList,
  type ConceptRow,
} from '../accounts-api'
import { IconArrowLeft } from '../Icons'
import Field from './Field'
import { failedSave, localError, type FieldMessages } from './form-errors'
import { resumenPath } from './resumen-search'

function supplierCountText(count: number): string {
  if (count === 0) return 'Sin proveedores'
  return count === 1 ? '1 proveedor' : `${count} proveedores`
}

function Conceptos() {
  const ids = useId()
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<ApiResult<ConceptList> | null>(null)

  const [newName, setNewName] = useState('')
  const [creating, setCreating] = useState(false)
  const [createFields, setCreateFields] = useState<FieldMessages>({})
  const [createFormError, setCreateFormError] = useState<string | null>(null)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [renameError, setRenameError] = useState<string | null>(null)

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    void listConcepts().then((next) => {
      if (current) setResult(next)
    })
    return () => {
      current = false
    }
  }, [attempt])

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setCreateFormError(null)
    if (newName.trim() === '') {
      setCreateFields(localError('name', 'name_required'))
      return
    }
    setCreateFields({})
    setCreating(true)
    const res = await createConcept({ name: newName })
    setCreating(false)
    if (res.ok) {
      setNewName('')
      setAttempt((n) => n + 1)
      return
    }
    const failure = failedSave(res)
    setCreateFields(failure.fields)
    setCreateFormError(failure.form)
  }

  function startEdit(concept: ConceptRow) {
    setConfirmDeleteId(null)
    setDeleteError(null)
    setEditingId(concept.id)
    setEditName(concept.name)
    setRenameError(null)
  }

  async function handleRename(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault()
    if (editName.trim() === '') {
      setRenameError(localError('name', 'name_required').name ?? null)
      return
    }
    setRenameError(null)
    setRenaming(true)
    const res = await updateConcept(id, { name: editName })
    setRenaming(false)
    if (res.ok) {
      setEditingId(null)
      setAttempt((n) => n + 1)
      return
    }
    const failure = failedSave(res)
    setRenameError(failure.fields.name ?? failure.form)
  }

  async function handleDelete(id: string) {
    setDeleteError(null)
    setDeleting(true)
    const res = await deleteConcept(id)
    setDeleting(false)
    if (res.ok || res.error === 'not_found') {
      setConfirmDeleteId(null)
      setAttempt((n) => n + 1)
      return
    }
    const failure = failedSave(res)
    setDeleteError(failure.form ?? 'No se pudo eliminar el concepto.')
  }

  return (
    <section className="screen screen-narrow">
      <div className="top-bar">
        <Link className="back" to={resumenPath()}>
          <IconArrowLeft size={16} />
          <span>Resumen</span>
        </Link>
      </div>

      <div>
        <h1>Conceptos</h1>
        <p className="muted">Agrupá tus proveedores por rubro para filtrarlos en el Resumen.</p>
      </div>

      <form className="form-card" onSubmit={(event) => void handleCreate(event)} noValidate>
        <Field id={`${ids}-new`} label="Nuevo concepto" error={createFields.name}>
          <input
            id={`${ids}-new`}
            placeholder="Ej. Verdulería, Bebidas, Limpieza"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
        </Field>
        {createFormError && (
          <p role="alert" className="error-banner">
            {createFormError}
          </p>
        )}
        <button type="submit" disabled={creating}>
          {creating ? 'Guardando…' : 'Agregar'}
        </button>
      </form>

      {result === null && <p className="muted">Cargando…</p>}

      {result !== null && !result.ok && (
        <div className="empty-card">
          <p className="empty-title">No pudimos cargar los conceptos.</p>
          <p className="muted">Revisá la conexión.</p>
          <button type="button" className="secondary compact-btn" onClick={() => setAttempt((n) => n + 1)}>
            Reintentar
          </button>
        </div>
      )}

      {result?.ok && result.value.concepts.length === 0 && (
        <div className="empty-card">
          <p className="empty-title">Todavía no hay conceptos.</p>
          <p className="muted">Creá uno arriba para asignarlo a tus proveedores.</p>
        </div>
      )}

      {result?.ok && result.value.concepts.length > 0 && (
        <div className="surface-card">
          <ul className="list">
            {result.value.concepts.map((concept) => {
              const isEditing = editingId === concept.id
              const isConfirmingDelete = confirmDeleteId === concept.id
              return (
                <li key={concept.id} className="row">
                  <span className="row-main">
                    <span className="row-title">{concept.name}</span>
                    <span className="muted">{supplierCountText(concept.supplierCount)}</span>
                  </span>
                  <span className="row-actions">
                    {!isEditing && (
                      <button
                        type="button"
                        className="link"
                        disabled={renaming || deleting}
                        onClick={() => startEdit(concept)}
                      >
                        Renombrar
                      </button>
                    )}
                    {!isConfirmingDelete && (
                      <button
                        type="button"
                        className="link danger-link row-action-end"
                        disabled={renaming || deleting}
                        onClick={() => {
                          setEditingId(null)
                          setRenameError(null)
                          setConfirmDeleteId(concept.id)
                          setDeleteError(null)
                        }}
                      >
                        Eliminar
                      </button>
                    )}
                  </span>

                  {isEditing && (
                    <form
                      className="inline-panel"
                      style={{ margin: '6px 0 0' }}
                      onSubmit={(event) => void handleRename(event, concept.id)}
                      noValidate
                    >
                      <Field id={`${ids}-edit-${concept.id}`} label="Nuevo nombre" error={renameError ?? undefined}>
                        <input
                          id={`${ids}-edit-${concept.id}`}
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                        />
                      </Field>
                      <div className="resolver-actions">
                        <button type="submit" className="compact-btn" disabled={renaming}>
                          {renaming ? 'Guardando…' : 'Guardar'}
                        </button>
                        <button
                          type="button"
                          className="secondary compact-btn"
                          disabled={renaming}
                          onClick={() => {
                            setEditingId(null)
                            setRenameError(null)
                          }}
                        >
                          Cancelar
                        </button>
                      </div>
                    </form>
                  )}

                  {isConfirmingDelete && (
                    <div className="inline-panel" style={{ margin: '6px 0 0' }}>
                      <p className="muted">
                        {concept.supplierCount === 0
                          ? `¿Eliminar “${concept.name}”?`
                          : concept.supplierCount === 1
                            ? `¿Eliminar “${concept.name}”? 1 proveedor quedará sin concepto.`
                            : `¿Eliminar “${concept.name}”? ${concept.supplierCount} proveedores quedarán sin concepto.`}
                      </p>
                      {deleteError && (
                        <p role="alert" className="error-banner">
                          {deleteError}
                        </p>
                      )}
                      <div className="resolver-actions">
                        <button
                          type="button"
                          className="compact-btn"
                          disabled={deleting}
                          onClick={() => void handleDelete(concept.id)}
                        >
                          {deleting ? 'Eliminando…' : 'Confirmar'}
                        </button>
                        <button
                          type="button"
                          className="secondary compact-btn"
                          disabled={deleting}
                          onClick={() => {
                            setConfirmDeleteId(null)
                            setDeleteError(null)
                          }}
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
    </section>
  )
}

export default Conceptos
