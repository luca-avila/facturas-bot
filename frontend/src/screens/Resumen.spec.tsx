import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ConceptRow } from '../accounts-api'
import Resumen from './Resumen'
import { ok, renderAt, stubApi, supplierList, supplierRow } from './screen-test'

const CONCEPT_1 = '11111111-1111-4111-8111-111111111111'
const CONCEPT_2 = '22222222-2222-4222-8222-222222222222'

describe('Resumen', () => {
  it('renders concept badges, filters by concept or Sin concepto, sorts by Concepto, and shows empty filter copy', async () => {
    const concepts: ConceptRow[] = [
      { id: CONCEPT_1, name: 'Bebidas', supplierCount: 1 },
      { id: CONCEPT_2, name: 'Limpieza', supplierCount: 0 },
    ]
    const allRows = [
      supplierRow({
        id: 'sup-1',
        name: 'Soda Sur',
        paymentTermDays: 30,
        concept: { id: CONCEPT_1, name: 'Bebidas' },
      }),
      supplierRow({
        id: 'sup-2',
        name: 'Panadería Sol',
        paymentTermDays: 15,
        concept: null,
      }),
    ]

    const fetch = stubApi({
      'GET /api/concepts': () => ok({ concepts }),
      'GET /api/suppliers': () => ok(supplierList(allRows)),
    })

    renderAt(<Resumen />, '/', '/')

    expect(await screen.findByText('Soda Sur')).toBeDefined()
    expect(screen.getByText('Panadería Sol')).toBeDefined()
    expect(screen.getByRole('link', { name: 'Conceptos' }).getAttribute('href')).toBe('/conceptos')
    expect(screen.getAllByText('Bebidas').length).toBeGreaterThanOrEqual(2) // option + badge

    // Filter by Sin concepto.
    fireEvent.change(screen.getByLabelText('Concepto'), { target: { value: 'none' } })
    await waitFor(() => {
      const urls = fetch.mock.calls.map(([url]) => url)
      expect(urls).toContain('/api/suppliers?sort=overdue&conceptId=none')
    })

    // Filter by a concept with no suppliers -> empty-filter message.
    fetch.mockImplementation((url: string) => {
      const parsed = new URL(url, 'http://localhost')
      if (parsed.pathname === '/api/concepts') {
        return Promise.resolve(Response.json({ concepts }, { status: 200 }))
      }
      const cId = parsed.searchParams.get('conceptId')
      const rows = cId === CONCEPT_2 ? [] : allRows
      return Promise.resolve(Response.json(supplierList(rows), { status: 200 }))
    })

    fireEvent.change(screen.getByLabelText('Concepto'), { target: { value: CONCEPT_2 } })
    expect(await screen.findByText('No hay proveedores que coincidan con el filtro.')).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    expect(await screen.findByText('Soda Sur')).toBeDefined()

    // Sort by Concepto.
    fireEvent.change(screen.getByLabelText('Ordenar'), { target: { value: 'concept' } })
    await waitFor(() => {
      const urls = fetch.mock.calls.map(([url]) => url)
      expect(urls).toContain('/api/suppliers?sort=concept')
    })
  })

  it('reads ?concepto= from the initial URL', async () => {
    const fetch = stubApi({
      'GET /api/concepts': () => ok({ concepts: [{ id: CONCEPT_1, name: 'Bebidas', supplierCount: 1 }] }),
      'GET /api/suppliers': () => ok(supplierList([])),
    })

    renderAt(<Resumen />, '/', `/?concepto=${CONCEPT_1}&orden=concept`)

    await waitFor(() => {
      const urls = fetch.mock.calls.map(([url]) => url)
      expect(urls).toContain(`/api/suppliers?sort=concept&conceptId=${CONCEPT_1}`)
    })
  })
})
