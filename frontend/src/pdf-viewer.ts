// Lazy-loaded PDF.js wrapper. Keeps pdfjs-dist (and its worker) out of the
// main bundle until the user picks or views a PDF.
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { MAX_PAGES, type PdfInspectionResult } from './photos'

const PDF_RENDER_SCALE = 1.5

export interface LoadedPdf {
  pageCount: number
  renderPage(pageNumber: number, canvas: HTMLCanvasElement, signal?: AbortSignal): Promise<void>
  destroy(): Promise<void>
}

interface ActiveRender {
  cancel: () => void
  done: Promise<void>
}

const activeRenders = new WeakMap<HTMLCanvasElement, ActiveRender>()

function isRenderCancelled(error: unknown): boolean {
  return error instanceof Error && error.name === 'RenderingCancelledException'
}

async function getPdfJs() {
  const pdfjs = await import('pdfjs-dist')
  if (pdfjs.GlobalWorkerOptions.workerSrc !== workerUrl) {
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  }
  return pdfjs
}

function hasPdfMagic(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  )
}

/** Checks PDF magic bytes, encryption, structure, and page count in the browser. */
export async function inspectPdfInBrowser(file: File): Promise<PdfInspectionResult> {
  const data = new Uint8Array(await file.arrayBuffer())
  if (!hasPdfMagic(data)) {
    return { ok: false, problem: 'pdf_invalid' }
  }
  const pdfjs = await getPdfJs()
  const task = pdfjs.getDocument({ data })
  let doc: Awaited<typeof task.promise>
  try {
    doc = await task.promise
  } catch (error) {
    await task.destroy().catch(() => undefined)
    if (error instanceof pdfjs.PasswordException || (error instanceof Error && error.name === 'PasswordException')) {
      return { ok: false, problem: 'pdf_encrypted' }
    }
    return { ok: false, problem: 'pdf_invalid' }
  }
  const pageCount = doc.numPages
  await task.destroy()
  if (!Number.isInteger(pageCount) || pageCount < 1) {
    return { ok: false, problem: 'pdf_invalid' }
  }
  if (pageCount > MAX_PAGES) {
    return { ok: false, problem: 'pdf_too_many_pages' }
  }
  return { ok: true, pageCount }
}

/** Loads a PDF from raw bytes for canvas rendering in *Documento*. */
export async function loadPdf(bytes: ArrayBuffer): Promise<LoadedPdf> {
  const pdfjs = await getPdfJs()
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes) })
  let doc: Awaited<typeof task.promise>
  try {
    doc = await task.promise
  } catch (error) {
    await task.destroy().catch(() => undefined)
    throw error
  }
  return {
    pageCount: doc.numPages,
    async renderPage(pageNumber: number, canvas: HTMLCanvasElement, signal?: AbortSignal): Promise<void> {
      const previous = activeRenders.get(canvas)
      if (previous !== undefined) {
        previous.cancel()
        await previous.done
      }
      if (signal?.aborted) return

      let cancelled = false
      let cancelRender: (() => void) | null = null
      const onAbort = () => {
        cancelled = true
        cancelRender?.()
      }
      signal?.addEventListener('abort', onAbort, { once: true })

      let resolveDone!: () => void
      const done = new Promise<void>((resolve) => {
        resolveDone = resolve
      })
      const entry: ActiveRender = {
        cancel: () => {
          cancelled = true
          cancelRender?.()
        },
        done,
      }
      activeRenders.set(canvas, entry)

      try {
        const page = await doc.getPage(pageNumber)
        if (cancelled || signal?.aborted) return
        const viewport = page.getViewport({ scale: PDF_RENDER_SCALE })
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        const renderTask = page.render({ canvas, viewport })
        cancelRender = () => renderTask.cancel()
        if (cancelled || signal?.aborted) {
          renderTask.cancel()
        }
        try {
          await renderTask.promise
        } catch (error) {
          if (cancelled || signal?.aborted || isRenderCancelled(error)) return
          throw error
        }
      } finally {
        signal?.removeEventListener('abort', onAbort)
        if (activeRenders.get(canvas) === entry) {
          activeRenders.delete(canvas)
        }
        resolveDone()
      }
    },
    destroy() {
      return task.destroy()
    },
  }
}
