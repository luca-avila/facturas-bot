import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ConceptRow } from '../accounts-api'
import Conceptos from './Conceptos'
import { ok, renderAt, stubApi } from './screen-test'

describe('Conceptos', () => {
  it('creates a concept, validates blank/duplicate errors, renames inline, and deletes with supplier count confirmation', async () => {
    let concepts: ConceptRow[] = [
      { id: 'c-1', name: 'Bebidas', supplierCount: 2 },
      { id: 'c-2', name: 'Limpieza', supplierCount: 0 },
    ]
    stubApi({
      'GET /api/concepts': () => ok({ concepts }),
      'POST /api/concepts': (body) => {
        const name = (body as { name: string }).name.trim()
        if (concepts.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
          return { status: 409, body: { errors: [{ field: 'name', code: 'concept_taken' }] } }
        }
        const created = { id: 'c-3', name, supplierCount: 0 }
        concepts = [...concepts, created]
        return { status: 201, body: { id: created.id, name: created.name } }
      },
      'PUT /api/concepts/c-2': (body) => {
        const name = (body as { name: string }).name.trim()
        concepts = concepts.map((c) => (c.id === 'c-2' ? { ...c, name } : c))
        return ok()
      },
      'DELETE /api/concepts/c-1': () => {
        concepts = concepts.filter((c) => c.id !== 'c-1')
        return ok()
      },
    })

    renderAt(<Conceptos />, '/conceptos', '/conceptos')

    expect(await screen.findByText('Bebidas')).toBeDefined()
    expect(screen.getByText('2 proveedores')).toBeDefined()
    expect(screen.getByText('Sin proveedores')).toBeDefined()

    // Blank submission shows client error.
    fireEvent.click(screen.getByRole('button', { name: 'Agregar' }))
    expect(await screen.findByText('Ingresá el nombre.')).toBeDefined()

    // Duplicate submission shows server 409 message.
    fireEvent.change(screen.getByLabelText('Nuevo concepto'), { target: { value: 'bebidas' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar' }))
    expect(await screen.findByText('Ya existe un concepto con ese nombre.')).toBeDefined()

    // Valid creation reloads list.
    fireEvent.change(screen.getByLabelText('Nuevo concepto'), { target: { value: 'Verdulería' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar' }))
    expect(await screen.findByText('Verdulería')).toBeDefined()

    // Inline rename of Limpieza -> Higiene.
    const renameButtons = screen.getAllByRole('button', { name: 'Renombrar' })
    fireEvent.click(renameButtons[1])
    fireEvent.change(screen.getByLabelText('Nuevo nombre'), { target: { value: 'Higiene' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Higiene')).toBeDefined()
    expect(screen.queryByText('Limpieza')).toBeNull()

    // Inline delete confirmation shows exact supplier count.
    const deleteButtons = screen.getAllByRole('button', { name: 'Eliminar' })
    fireEvent.click(deleteButtons[0])
    expect(await screen.findByText('¿Eliminar “Bebidas”? 2 proveedores quedarán sin concepto.')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => {
      expect(screen.queryByText('Bebidas')).toBeNull()
    })
  })
})
