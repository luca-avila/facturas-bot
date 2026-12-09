import { beforeEach, describe, expect, it, vi } from 'vitest'

const getDocumentMock = vi.fn()

class MockPasswordException extends Error {
  constructor() {
    super('Password required')
    this.name = 'PasswordException'
  }
}

vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({
  default: '/assets/pdf.worker.mock.mjs',
}))

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerSrc: '' },
  PasswordException: MockPasswordException,
  getDocument: (...args: unknown[]) => getDocumentMock(...args),
}))

import { inspectPdfInBrowser, loadPdf } from './pdf-viewer'

function pdfFile(bytes: Uint8Array<ArrayBuffer>, name = 'factura.pdf'): File {
  return new File([bytes], name, { type: 'application/pdf' })
}

describe('inspectPdfInBrowser', () => {
  beforeEach(() => {
    getDocumentMock.mockReset()
  })

  it('rejects files without %PDF- magic bytes before invoking pdfjs', async () => {
    const result = await inspectPdfInBrowser(pdfFile(new Uint8Array([0x25, 0x50, 0x4e, 0x47])))
    expect(result).toEqual({ ok: false, problem: 'pdf_invalid' })
    expect(getDocumentMock).not.toHaveBeenCalled()
  })

  it('maps PasswordException to pdf_encrypted and destroys the loading task', async () => {
    const destroy = vi.fn().mockResolvedValue(undefined)
    getDocumentMock.mockReturnValue({
      promise: Promise.reject(new MockPasswordException()),
      destroy,
    })

    const result = await inspectPdfInBrowser(pdfFile(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])))
    expect(result).toEqual({ ok: false, problem: 'pdf_encrypted' })
    expect(destroy).toHaveBeenCalledTimes(1)
  })

  it('rejects PDFs with more than 10 pages', async () => {
    const destroy = vi.fn().mockResolvedValue(undefined)
    getDocumentMock.mockReturnValue({
      promise: Promise.resolve({ numPages: 11 }),
      destroy,
    })

    const result = await inspectPdfInBrowser(pdfFile(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])))
    expect(result).toEqual({ ok: false, problem: 'pdf_too_many_pages' })
    expect(destroy).toHaveBeenCalledTimes(1)
  })

  it('returns pageCount for a valid PDF within 1..10 pages', async () => {
    const destroy = vi.fn().mockResolvedValue(undefined)
    getDocumentMock.mockReturnValue({
      promise: Promise.resolve({ numPages: 3 }),
      destroy,
    })

    const result = await inspectPdfInBrowser(pdfFile(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])))
    expect(result).toEqual({ ok: true, pageCount: 3 })
    expect(destroy).toHaveBeenCalledTimes(1)
  })
})

describe('loadPdf', () => {
  beforeEach(() => {
    getDocumentMock.mockReset()
  })

  it('destroys the loading task if loading rejects', async () => {
    const destroy = vi.fn().mockResolvedValue(undefined)
    getDocumentMock.mockReturnValue({
      promise: Promise.reject(new Error('corrupt')),
      destroy,
    })

    await expect(loadPdf(new ArrayBuffer(8))).rejects.toThrow('corrupt')
    expect(destroy).toHaveBeenCalledTimes(1)
  })

  it('cancels and waits for a prior render on the same canvas before starting a new one', async () => {
    const canvas = { width: 0, height: 0 } as HTMLCanvasElement
    const events: string[] = []
    let activeCount = 0

    const render = vi.fn(() => {
      activeCount += 1
      expect(activeCount).toBe(1)
      let rejectRender!: (reason: unknown) => void
      let resolveRender!: () => void
      const promise = new Promise<void>((resolve, reject) => {
        resolveRender = resolve
        rejectRender = reject
      })
      const callIndex = render.mock.calls.length
      events.push(`start-${callIndex}`)
      if (callIndex === 2) {
        queueMicrotask(() => {
          activeCount -= 1
          events.push(`finish-${callIndex}`)
          resolveRender()
        })
      }
      let cancelled = false
      return {
        promise,
        cancel: () => {
          if (cancelled) return
          cancelled = true
          events.push(`cancel-${callIndex}`)
          activeCount -= 1
          const err = new Error('Rendering cancelled')
          err.name = 'RenderingCancelledException'
          rejectRender(err)
        },
      }
    })

    getDocumentMock.mockReturnValue({
      promise: Promise.resolve({
        numPages: 1,
        getPage: vi.fn().mockResolvedValue({
          getViewport: () => ({ width: 200, height: 300 }),
          render,
        }),
      }),
      destroy: vi.fn().mockResolvedValue(undefined),
    })

    const loaded = await loadPdf(new ArrayBuffer(8))
    const c1 = new AbortController()
    const first = loaded.renderPage(1, canvas, c1.signal)
    // Yield so first render reaches page.render().
    await new Promise((resolve) => setTimeout(resolve, 0))
    c1.abort()
    const second = loaded.renderPage(1, canvas)

    await Promise.all([first, second])
    expect(events).toEqual(['start-1', 'cancel-1', 'start-2', 'finish-2'])
  })
})
