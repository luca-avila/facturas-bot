import { fireEvent, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as accountsApi from '../accounts-api'
import { MAX_PDF_BYTES } from '../photos'
import { renderAt } from './screen-test'
import Subir from './Subir'

const inspectPdfMock = vi.fn()

vi.mock('../pdf-viewer', () => ({
  inspectPdfInBrowser: (...args: unknown[]) => inspectPdfMock(...args),
  loadPdf: vi.fn(),
}))

function dropzone() {
  const card = screen.getByText('Sacá fotos de las hojas o elegí un PDF.').closest('.dropzone-card')
  expect(card).not.toBeNull()
  return card!
}

describe('Subir', () => {
  beforeEach(() => {
    inspectPdfMock.mockReset()
    vi.restoreAllMocks()
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test-preview')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  })

  it('shows the Spanish format error when dropping an unsupported file onto the dropzone', async () => {
    renderAt(<Subir />, '/subir', '/subir')

    const heic = new File(['not-heic'], 'IMG_1.HEIC', { type: 'image/heic' })
    fireEvent.drop(dropzone(), {
      dataTransfer: { files: [heic] },
    })

    expect(
      await screen.findByText('Este formato no se puede subir (HEIC). Sacá la foto desde la app o elegí JPG, PNG o PDF.'),
    ).toBeDefined()
    expect((screen.getByRole('button', { name: 'Subir documento' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('accepts a valid PDF, hides photo-only controls, and submits the original PDF file', async () => {
    inspectPdfMock.mockResolvedValue({ ok: true, pageCount: 3 })
    const uploadSpy = vi.spyOn(accountsApi, 'uploadPhotos').mockResolvedValue({
      ok: true,
      id: 'doc-pdf-1',
      alreadyUploaded: false,
    })

    renderAt(<Subir />, '/subir', '/subir')

    const pdfFile = new File(['%PDF-1.4\n'], 'factura.pdf', { type: 'application/pdf' })
    fireEvent.drop(dropzone(), {
      dataTransfer: { files: [pdfFile] },
    })

    expect(await screen.findByText('factura.pdf · 3 páginas')).toBeDefined()
    expect(screen.getByText('PDF')).toBeDefined()
    expect(screen.getByText('3 páginas')).toBeDefined()
    expect(screen.queryByRole('button', { name: '+ Agregar página' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Galería' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Mover antes' })).toBeNull()

    const submit = screen.getByRole('button', { name: 'Subir documento' }) as HTMLButtonElement
    expect(submit.disabled).toBe(false)
    fireEvent.click(submit)

    expect(uploadSpy).toHaveBeenCalledTimes(1)
    expect(uploadSpy.mock.calls[0][0]).toEqual([pdfFile])
  })

  it('rejects mixing a PDF and a photo or dropping two PDFs on the dropzone', async () => {
    renderAt(<Subir />, '/subir', '/subir')

    const pdfFile = new File(['%PDF-1.4\n'], 'factura.pdf', { type: 'application/pdf' })
    const jpgFile = new File(['jpg'], 'pagina.jpg', { type: 'image/jpeg' })

    fireEvent.drop(dropzone(), { dataTransfer: { files: [jpgFile, pdfFile] } })
    expect(await screen.findByText('No se pueden mezclar fotos y PDF en un mismo documento.')).toBeDefined()

    const pdf2 = new File(['%PDF-1.4\n'], 'otra.pdf', { type: 'application/pdf' })
    fireEvent.drop(dropzone(), { dataTransfer: { files: [pdfFile, pdf2] } })
    expect(await screen.findByText('Solo podés subir un PDF por documento.')).toBeDefined()
  })

  it('rejects adding photos when a PDF is already queued without corrupting the list', async () => {
    inspectPdfMock.mockResolvedValue({ ok: true, pageCount: 2 })
    renderAt(<Subir />, '/subir', '/subir')

    const pdfFile = new File(['%PDF-1.4\n'], 'factura.pdf', { type: 'application/pdf' })
    fireEvent.drop(dropzone(), { dataTransfer: { files: [pdfFile] } })
    expect(await screen.findByText('factura.pdf · 2 páginas')).toBeDefined()

    const gallery = document.querySelector('input[type="file"][multiple]') as HTMLInputElement
    expect(gallery.accept).toContain('application/pdf')

    const jpgFile = new File(['jpg'], 'pagina.jpg', { type: 'image/jpeg' })
    fireEvent.change(gallery, { target: { files: [jpgFile] } })

    expect(await screen.findByText('No se pueden mezclar fotos y PDF en un mismo documento.')).toBeDefined()
    expect(screen.getByText('factura.pdf · 2 páginas')).toBeDefined()
    expect(screen.queryByText('Página 2')).toBeNull()
  })

  it('rejects adding a PDF when photos are already queued without corrupting the list', async () => {
    renderAt(<Subir />, '/subir', '/subir')

    const jpgFile = new File(['jpg'], 'pagina.jpg', { type: 'image/jpeg' })
    fireEvent.drop(dropzone(), { dataTransfer: { files: [jpgFile] } })
    expect(await screen.findByText('Página 1')).toBeDefined()

    const gallery = document.querySelector('input[type="file"][multiple]') as HTMLInputElement
    const pdfFile = new File(['%PDF-1.4\n'], 'factura.pdf', { type: 'application/pdf' })
    fireEvent.change(gallery, { target: { files: [pdfFile] } })

    expect(await screen.findByText('No se pueden mezclar fotos y PDF en un mismo documento.')).toBeDefined()
    expect(screen.getByText('Página 1')).toBeDefined()
    expect(screen.queryByText(/factura\.pdf/)).toBeNull()
  })

  it.each([
    ['pdf_encrypted', 'Este PDF tiene contraseña. Subí una copia sin contraseña.'],
    ['pdf_too_many_pages', 'El PDF tiene más de 10 páginas. Subí un archivo de hasta 10 páginas.'],
    ['pdf_invalid', 'No se pudo leer este PDF. Probá con otro archivo.'],
  ] as const)('shows Spanish error for %s and keeps upload disabled', async (problem, message) => {
    inspectPdfMock.mockResolvedValue({ ok: false, problem })
    renderAt(<Subir />, '/subir', '/subir')

    const pdfFile = new File(['%PDF-1.4\n'], 'bad.pdf', { type: 'application/pdf' })
    fireEvent.drop(dropzone(), { dataTransfer: { files: [pdfFile] } })

    expect(await screen.findByText(message)).toBeDefined()
    expect((screen.getByRole('button', { name: 'Subir documento' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('rejects a PDF larger than 20 MiB', async () => {
    renderAt(<Subir />, '/subir', '/subir')

    const big = new File([new Uint8Array(MAX_PDF_BYTES + 1)], 'grande.pdf', { type: 'application/pdf' })
    fireEvent.drop(dropzone(), { dataTransfer: { files: [big] } })

    expect(await screen.findByText('El PDF pesa más de 20 MB.')).toBeDefined()
    expect(inspectPdfMock).not.toHaveBeenCalled()
    expect((screen.getByRole('button', { name: 'Subir documento' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
