import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import Subir from './Subir'
import { renderAt } from './screen-test'

describe('Subir', () => {
  it('shows the Spanish format error when dropping a non-image file onto the dropzone', async () => {
    renderAt(<Subir />, '/subir', '/subir')

    const dropzone = screen.getByText('Encuadrá la hoja entera. Una foto por página.').closest('.dropzone-card')
    expect(dropzone).not.toBeNull()

    const pdf = new File(['%PDF-1.4'], 'factura.pdf', { type: 'application/pdf' })
    fireEvent.drop(dropzone!, {
      dataTransfer: { files: [pdf] },
    })

    expect(
      await screen.findByText('Este formato no se puede subir (PDF). Sacá la foto desde la app o elegí JPG/PNG.'),
    ).toBeDefined()
    expect((screen.getByRole('button', { name: 'Subir documento' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
