import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ConceptRow, SupplierAccount, SupplierInput } from '../accounts-api'
import SupplierForm from './SupplierForm'
import { ok, renderAt, stubApi } from './screen-test'

const CONCEPT_1 = '11111111-1111-4111-8111-111111111111'
const CONCEPT_2 = '22222222-2222-4222-8222-222222222222'
const CONCEPT_NEW = '33333333-3333-4333-8333-333333333333'

function existingSupplier(concept: SupplierAccount['concept']): SupplierAccount {
  return {
    id: 'sup-1',
    name: 'Panadería Sol',
    legalName: 'Sol S.R.L.',
    cuit: null,
    paymentTermDays: 30,
    concept,
    notes: 'Martes',
    notDue: '0.00',
    overdue: '0.00',
    credit: '0.00',
    balance: '0.00',
    today: '2026-11-26',
    documents: [],
    payments: [],
  }
}

describe('SupplierForm', () => {
  it('loads concepts, creates a new concept inline without losing unsaved inputs, and submits conceptId', async () => {
    const concepts: ConceptRow[] = [
      { id: CONCEPT_1, name: 'Bebidas', supplierCount: 1 },
      { id: CONCEPT_2, name: 'Verdulería', supplierCount: 0 },
    ]
    const submitted: SupplierInput[] = []
    stubApi({
      'GET /api/concepts': () => ok({ concepts }),
      'POST /api/concepts': (body) => {
        const name = (body as { name: string }).name.trim()
        if (name.toLowerCase() === 'bebidas') {
          return { status: 409, body: { errors: [{ field: 'name', code: 'concept_taken' }] } }
        }
        return { status: 201, body: { id: CONCEPT_NEW, name } }
      },
      'POST /api/suppliers': (body) => {
        submitted.push(body as SupplierInput)
        return { status: 201, body: { id: 'sup-new' } }
      },
    })

    renderAt(<SupplierForm />, '/proveedores/nuevo', '/proveedores/nuevo')

    expect(await screen.findByRole('option', { name: 'Bebidas' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Administrar conceptos' }).getAttribute('href')).toBe('/conceptos')

    fireEvent.change(screen.getByLabelText('Nombre (como lo llaman ustedes)'), { target: { value: 'Tambo Sur' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /Proveedor informal/ }))
    fireEvent.change(screen.getByLabelText('Plazo de pago'), { target: { value: '15' } })

    fireEvent.click(screen.getByRole('button', { name: '+ Nuevo concepto' }))
    fireEvent.change(screen.getByLabelText('Nombre del concepto'), { target: { value: 'bebidas' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear concepto' }))
    expect(await screen.findByText('Ya existe un concepto con ese nombre.')).toBeDefined()

    fireEvent.change(screen.getByLabelText('Nombre del concepto'), { target: { value: 'Lácteos' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear concepto' }))

    await waitFor(() => {
      const select = screen.getByLabelText('Concepto') as HTMLSelectElement
      expect(select.value).toBe(CONCEPT_NEW)
    })
    expect((screen.getByLabelText('Nombre (como lo llaman ustedes)') as HTMLInputElement).value).toBe('Tambo Sur')
    expect((screen.getByLabelText('Plazo de pago') as HTMLInputElement).value).toBe('15')

    fireEvent.click(screen.getByRole('button', { name: 'Guardar proveedor' }))
    await waitFor(() => expect(submitted).toHaveLength(1))
    expect(submitted[0]).toEqual({
      name: 'Tambo Sur',
      legalName: '',
      cuit: null,
      paymentTermDays: 15,
      conceptId: CONCEPT_NEW,
      notes: '',
    })
  })

  it('preselects the existing concept on edit and clears it to null when Sin concepto is chosen', async () => {
    const concepts: ConceptRow[] = [
      { id: CONCEPT_1, name: 'Bebidas', supplierCount: 1 },
      { id: CONCEPT_2, name: 'Verdulería', supplierCount: 0 },
    ]
    const updated: SupplierInput[] = []
    stubApi({
      'GET /api/concepts': () => ok({ concepts }),
      'GET /api/suppliers/sup-1': () => ok(existingSupplier({ id: CONCEPT_1, name: 'Bebidas' })),
      'PUT /api/suppliers/sup-1': (body) => {
        updated.push(body as SupplierInput)
        return ok()
      },
    })

    renderAt(<SupplierForm />, '/proveedores/:id/editar', '/proveedores/sup-1/editar')

    await waitFor(() => {
      expect((screen.getByLabelText('Concepto') as HTMLSelectElement).value).toBe(CONCEPT_1)
    })

    fireEvent.change(screen.getByLabelText('Concepto'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(updated).toHaveLength(1))
    expect(updated[0].conceptId).toBeNull()
  })

  it('ignores repeated Enter presses in the inline concept input while creation is in flight', async () => {
    let resolveCreate!: (res: Response) => void
    let postCalls = 0
    const fetch = stubApi({
      'GET /api/concepts': () => ok({ concepts: [] }),
    })
    fetch.mockImplementation((url: string, init?: RequestInit) => {
      const path = new URL(url, 'http://localhost').pathname
      if (path === '/api/concepts' && init?.method === 'POST') {
        postCalls += 1
        return new Promise<Response>((resolve) => {
          resolveCreate = resolve
        })
      }
      return Promise.resolve(Response.json({ concepts: [] }, { status: 200 }))
    })

    renderAt(<SupplierForm />, '/proveedores/nuevo', '/proveedores/nuevo')

    fireEvent.click(await screen.findByRole('button', { name: '+ Nuevo concepto' }))
    const input = screen.getByLabelText('Nombre del concepto')
    fireEvent.change(input, { target: { value: 'Lácteos' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(postCalls).toBe(1)

    resolveCreate(Response.json({ id: CONCEPT_NEW, name: 'Lácteos' }, { status: 201 }))
    await waitFor(() => {
      expect((screen.getByLabelText('Concepto') as HTMLSelectElement).value).toBe(CONCEPT_NEW)
    })
  })
})
