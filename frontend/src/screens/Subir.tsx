import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { uploadPhotos } from '../accounts-api'
import { formatPageCount } from '../format'
import { IconArrowDown, IconArrowUp, IconCamera, IconClose, IconDropzone, IconGallery } from '../Icons'
import {
  FIELD_ERROR_MESSAGES,
  PDF_ENCRYPTED_MESSAGE,
  PDF_INVALID_MESSAGE,
  PDF_TOO_LARGE_MESSAGE,
  PDF_TOO_MANY_PAGES_MESSAGE,
  PHOTO_TOO_LARGE_MESSAGE,
  UPLOAD_FAILED_MESSAGE,
  UPLOAD_MIXED_TYPES_MESSAGE,
  photoFormatMessage,
} from '../labels'
import { isPdfFile, MAX_PAGES, prepareUploadFile, type PreparedUploadFile } from '../photos'
import { canUpload, movePage, newPage, removePage, withServerErrors, type PageProblem, type UploadPage } from './upload-pages'

type Phase = 'list' | 'uploading' | 'offline'

function problemMessage(problem: PageProblem): string {
  switch (problem.kind) {
    case 'format':
      return photoFormatMessage(problem.format)
    case 'too_large':
      return PHOTO_TOO_LARGE_MESSAGE
    case 'pdf_too_large':
      return PDF_TOO_LARGE_MESSAGE
    case 'pdf_encrypted':
      return PDF_ENCRYPTED_MESSAGE
    case 'pdf_too_many_pages':
      return PDF_TOO_MANY_PAGES_MESSAGE
    case 'pdf_invalid':
      return PDF_INVALID_MESSAGE
    case 'server':
      return FIELD_ERROR_MESSAGES[problem.code]
  }
}

function prepared(page: UploadPage, result: PreparedUploadFile, previewUrl: string | null): UploadPage {
  if (result.ok) {
    return {
      ...page,
      kind: result.kind,
      pageCount: result.kind === 'pdf' ? result.pageCount : null,
      state: 'ready',
      blob: result.blob,
      previewUrl,
      problem: null,
    }
  }
  const problem: PageProblem =
    result.kind === 'pdf'
      ? result.problem === 'too_large'
        ? { kind: 'pdf_too_large' }
        : { kind: result.problem }
      : result.problem === 'format'
        ? { kind: 'format', format: result.format }
        : { kind: 'too_large' }
  return { ...page, kind: result.kind, state: 'problem', problem }
}

/** *Subir* (4a–4e): photograph or pick the pages, order them, and upload them as one document. */
function Subir() {
  const navigate = useNavigate()
  const [pages, setPages] = useState<UploadPage[]>([])
  const [phase, setPhase] = useState<Phase>('list')
  const [progress, setProgress] = useState(0)
  const [message, setMessage] = useState<string | null>(null)
  const [tooMany, setTooMany] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [viewing, setViewing] = useState<number | null>(null)
  // Bumped after each preparation, so the next one starts.
  const [preparedCount, setPreparedCount] = useState(0)

  const cameraInput = useRef<HTMLInputElement>(null)
  const galleryInput = useRef<HTMLInputElement>(null)
  /** The picked file of each page still being prepared. */
  const files = useRef(new Map<number, File>())
  /** Every object URL this screen made and hasn't revoked yet. */
  const previewUrls = useRef(new Set<string>())
  const pagesRef = useRef(pages)
  const preparing = useRef(false)
  const mounted = useRef(true)
  const upload = useRef<AbortController | null>(null)

  useEffect(() => {
    pagesRef.current = pages
  }, [pages])

  useEffect(() => {
    mounted.current = true
    const urls = previewUrls.current
    return () => {
      mounted.current = false
      upload.current?.abort()
      for (const url of urls) URL.revokeObjectURL(url)
      urls.clear()
    }
  }, [])

  // One page at a time, which keeps a phone's memory low.
  useEffect(() => {
    if (preparing.current) return
    const next = pages.find((page) => page.state === 'preparing')
    const file = next === undefined ? undefined : files.current.get(next.key)
    if (next === undefined || file === undefined) return
    preparing.current = true
    void prepareUploadFile(file).then((result) => {
      preparing.current = false
      files.current.delete(next.key)
      if (!mounted.current) return
      if (pagesRef.current.some((page) => page.key === next.key)) {
        const previewUrl = result.ok && result.kind === 'photo' ? URL.createObjectURL(result.blob) : null
        if (previewUrl !== null) previewUrls.current.add(previewUrl)
        setPages((current) => current.map((page) => (page.key === next.key ? prepared(page, result, previewUrl) : page)))
      }
      setPreparedCount((n) => n + 1)
    })
  }, [pages, preparedCount])

  function revoke(page: UploadPage) {
    if (page.previewUrl !== null) {
      URL.revokeObjectURL(page.previewUrl)
      previewUrls.current.delete(page.previewUrl)
    }
    files.current.delete(page.key)
  }

  function queueFiles(picked: File[]) {
    if (picked.length === 0) return
    const hasQueuedPdf = pages.some((page) => page.kind === 'pdf')
    const pickedPdfCount = picked.filter(isPdfFile).length

    if (hasQueuedPdf) {
      setMessage(pickedPdfCount === picked.length ? 'Solo podés subir un PDF por documento.' : UPLOAD_MIXED_TYPES_MESSAGE)
      return
    }
    if (pickedPdfCount > 0 && pickedPdfCount < picked.length) {
      setMessage(UPLOAD_MIXED_TYPES_MESSAGE)
      return
    }
    if (pickedPdfCount > 0) {
      if (picked.length > 1) {
        setMessage('Solo podés subir un PDF por documento.')
        return
      }
      if (pages.length > 0) {
        setMessage(UPLOAD_MIXED_TYPES_MESSAGE)
        return
      }
      const page = newPage(picked[0].name, 'pdf')
      files.current.set(page.key, picked[0])
      setTooMany(false)
      setMessage(null)
      setPages([page])
      return
    }

    const room = MAX_PAGES - pages.length
    const added = picked.slice(0, Math.max(0, room)).map((file) => {
      const page = newPage(file.name, 'photo')
      files.current.set(page.key, file)
      return page
    })
    setTooMany(picked.length > room)
    setMessage(null)
    if (added.length > 0) setPages((current) => [...current, ...added])
  }

  function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const picked = [...(event.target.files ?? [])]
    // So the same file can be picked again.
    event.target.value = ''
    queueFiles(picked)
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragging(false)
    const dropped = [...event.dataTransfer.files]
    if (dropped.length > 0) queueFiles(dropped)
  }

  function remove(index: number) {
    const page = pages[index]
    if (page === undefined) return
    revoke(page)
    if (viewing === page.key) setViewing(null)
    setTooMany(false)
    setPages(removePage(pages, index))
  }

  function discardAll() {
    for (const page of pages) revoke(page)
    setPages([])
    setTooMany(false)
    setMessage(null)
    setPhase('list')
  }

  async function send() {
    const sent = pages
    const blobs = sent.flatMap((page) => (page.blob === null ? [] : [page.blob]))
    const controller = new AbortController()
    upload.current = controller
    setMessage(null)
    setProgress(0)
    setPhase('uploading')
    const result = await uploadPhotos(blobs, { onProgress: setProgress, signal: controller.signal })
    upload.current = null
    if (!mounted.current) return
    if (result.ok) {
      void navigate(`/documentos/${result.id}`, { replace: true, state: { alreadyUploaded: result.alreadyUploaded } })
      return
    }
    switch (result.error) {
      case 'unavailable':
        setPhase('offline')
        return
      case 'rejected':
        setPages(withServerErrors(sent, result.pageErrors))
        if (result.pageErrors.length === 0) setMessage(UPLOAD_FAILED_MESSAGE)
        break
      case 'too_large':
        setMessage(
          sent[0]?.kind === 'pdf'
            ? PDF_TOO_LARGE_MESSAGE
            : 'Alguna foto es demasiado grande. Quitala y volvé a intentar.',
        )
        break
      case 'aborted':
      case 'unauthorized':
        break
    }
    setPhase('list')
  }

  const inputs = (
    <>
      <input
        ref={cameraInput}
        className="visually-hidden"
        type="file"
        accept="image/*"
        capture="environment"
        tabIndex={-1}
        aria-hidden="true"
        onChange={addFiles}
      />
      <input
        ref={galleryInput}
        className="visually-hidden"
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf,.pdf"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        onChange={addFiles}
      />
    </>
  )

  const isPdf = pages.some((page) => page.kind === 'pdf')

  if (phase === 'uploading') {
    const percent = Math.round(progress * 100)
    const pdfPageCount = pages[0]?.pageCount ?? null
    const uploadingLabel = isPdf
      ? pdfPageCount !== null
        ? `Subiendo PDF (${formatPageCount(pdfPageCount)})…`
        : 'Subiendo PDF…'
      : `Subiendo ${formatPageCount(pages.length)}…`
    return (
      <section className="screen screen-narrow">
        <h1>Subiendo</h1>
        <div className="form-card">
          <p className="notice">{uploadingLabel}</p>
          <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <span style={{ width: `${percent}%` }} />
          </div>
          <p className="muted tabular">{percent} %</p>
          <button type="button" className="secondary" onClick={() => upload.current?.abort()}>
            Cancelar
          </button>
        </div>
      </section>
    )
  }

  if (phase === 'offline') {
    return (
      <section className="screen screen-narrow">
        <h1>Subiendo</h1>
        <div className="form-card">
          <p className="empty-title">Se cortó la conexión.</p>
          <p className="muted">Los archivos siguen en este dispositivo. Cuando vuelva la señal, reintentá.</p>
          <div className="buttons">
            <button type="button" onClick={() => void send()}>
              Reintentar
            </button>
            <button type="button" className="secondary" onClick={discardAll}>
              Descartar
            </button>
          </div>
        </div>
      </section>
    )
  }

  const full = pages.length >= MAX_PAGES
  const hasProblem = pages.some((page) => page.problem !== null)
  const viewed = pages.find((page) => page.key === viewing)

  if (pages.length === 0) {
    return (
      <section className="screen screen-narrow">
        {inputs}
        <h1>Subir documento</h1>
        <div
          className={dragging ? 'dropzone-card dragging' : 'dropzone-card'}
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
        >
          <span className="dropzone-icon">
            <IconDropzone size={24} />
          </span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <p className="empty-title">Sacá fotos de las hojas o elegí un PDF.</p>
            <p className="hint">
              Fotos JPG, PNG o WebP, o 1 PDF de hasta {MAX_PAGES} páginas. También podés arrastrarlos acá.
            </p>
          </div>
          {message !== null && <p className="error-banner">{message}</p>}
          <div className="buttons">
            <button type="button" onClick={() => cameraInput.current?.click()}>
              <IconCamera size={18} />
              <span>Sacar foto</span>
            </button>
            <button type="button" className="secondary" onClick={() => galleryInput.current?.click()}>
              <IconGallery size={18} />
              <span>Galería</span>
            </button>
          </div>
        </div>
      </section>
    )
  }

  const pillText = isPdf
    ? pages[0]?.pageCount !== null
      ? formatPageCount(pages[0].pageCount)
      : 'PDF'
    : formatPageCount(pages.length)

  return (
    <section className="screen screen-narrow">
      {inputs}
      <div className="top-bar">
        <Link className="back" to="/subidas" aria-label="Salir sin subir">
          <IconClose size={18} />
          <span>Salir</span>
        </Link>
        <span className="step-pill">{pillText}</span>
      </div>

      <ol className="list upload-pages">
        {pages.map((page, index) => (
          <li key={page.key} className="upload-page">
            <div className="upload-page-main">
              {page.kind === 'pdf' ? (
                <span className="thumb thumb-pdf">PDF</span>
              ) : page.previewUrl !== null ? (
                <button
                  type="button"
                  className="thumb"
                  aria-label={`Ver página ${index + 1}`}
                  onClick={() => setViewing(page.key)}
                >
                  <img src={page.previewUrl} alt="" />
                </button>
              ) : (
                <span className="thumb thumb-empty">
                  {page.problem?.kind === 'format' ? (page.problem.format ?? '?') : ''}
                </span>
              )}
              <span className="upload-page-title">
                {page.kind === 'pdf'
                  ? page.state === 'preparing'
                    ? 'Preparando PDF…'
                    : page.pageCount !== null
                      ? `${page.fileName} · ${formatPageCount(page.pageCount)}`
                      : page.fileName
                  : page.state === 'preparing'
                    ? 'Preparando…'
                    : `Página ${index + 1}`}
              </span>
              <span className="upload-page-actions">
                {!isPdf && (
                  <>
                    <button
                      type="button"
                      className="icon"
                      aria-label="Mover antes"
                      disabled={index === 0}
                      onClick={() => setPages(movePage(pages, index, -1))}
                    >
                      <IconArrowUp size={16} />
                    </button>
                    <button
                      type="button"
                      className="icon"
                      aria-label="Mover después"
                      disabled={index === pages.length - 1}
                      onClick={() => setPages(movePage(pages, index, 1))}
                    >
                      <IconArrowDown size={16} />
                    </button>
                  </>
                )}
                <button type="button" className="icon" aria-label="Quitar página" onClick={() => remove(index)}>
                  <IconClose size={16} />
                </button>
              </span>
            </div>
            {page.problem !== null && (
              <p className="field-error">
                {problemMessage(page.problem)}
                {page.problem.kind === 'server' &&
                  page.problem.code === 'photo_in_other_document' &&
                  page.problem.documentId !== null && (
                    <>
                      {' '}
                      <Link to={`/documentos/${page.problem.documentId}`}>Ver documento</Link>
                    </>
                  )}
              </p>
            )}
          </li>
        ))}
      </ol>

      {!isPdf && (
        <div className="pair-buttons">
          <button type="button" className="secondary" disabled={full} onClick={() => cameraInput.current?.click()}>
            + Agregar página
          </button>
          <button type="button" className="secondary" disabled={full} onClick={() => galleryInput.current?.click()}>
            Galería
          </button>
        </div>
      )}
      {!isPdf && (full || tooMany) && <p className="muted">Hasta {MAX_PAGES} páginas por documento.</p>}

      {hasProblem && (
        <p className="field-error">
          {isPdf ? 'Quitá el archivo marcado para subir otro.' : 'Quitá o reemplazá las páginas marcadas para subir.'}
        </p>
      )}
      {message !== null && <p className="error-banner">{message}</p>}
      <button type="button" disabled={!canUpload(pages)} onClick={() => void send()}>
        Subir documento
      </button>

      {viewed?.previewUrl != null && (
        <div className="photo-viewer" role="dialog" aria-label={`Página ${pages.indexOf(viewed) + 1}`}>
          <img src={viewed.previewUrl} alt={`Página ${pages.indexOf(viewed) + 1}`} />
          <button type="button" onClick={() => setViewing(null)}>
            Cerrar
          </button>
        </div>
      )}
    </section>
  )
}

export default Subir
