import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { ErrorDocumentRow } from './accounts-api'
import Shell from './Shell'
import { documentDetail, errorRow, ok, stubApi, supplierList, supplierRow } from './screens/screen-test'

describe('Shell error badge sync', () => {
  it('updates the A resolver badge immediately after resolving an error in place', async () => {
    let resolved = false
    stubApi({
      'GET /api/error-documents': () => {
        const documents: ErrorDocumentRow[] = resolved
          ? []
          : [
              errorRow({
                id: 'doc-dup',
                type: 'delivery_note',
                letter: null,
                number: null,
                supplier: { id: 'sup-1', name: 'Panadería Sol' },
                issues: ['duplicate_suspected'],
                suspectedDuplicateId: 'doc-orig',
              }),
            ]
        return ok({
          summary: { count: documents.length, amount: resolved ? '0.00' : '1000.00', supplierName: null },
          documents,
        })
      },
      'GET /api/suppliers': () =>
        ok(supplierList([supplierRow({ id: 'sup-1', name: 'Panadería Sol', paymentTermDays: 30 })])),
      'POST /api/documents/doc-dup/issues/duplicate_suspected/accept': () => {
        resolved = true
        return ok()
      },
    })

    render(
      <MemoryRouter initialEntries={['/a-resolver']}>
        <Shell user={{ name: 'Ana', email: 'ana@example.com' }} onSignOut={() => {}} />
      </MemoryRouter>,
    )

    await screen.findByRole('button', { name: 'Aceptar igual' })
    expect(screen.getAllByText('1').length).toBeGreaterThanOrEqual(1)

    fireEvent.click(screen.getByRole('button', { name: 'Aceptar igual' }))
    expect(await screen.findByText('No hay nada para resolver.')).toBeDefined()

    await waitFor(() => {
      const resolverLinks = screen.getAllByRole('link', { name: /A resolver/ })
      for (const link of resolverLinks) {
        expect(link.textContent).not.toContain('1')
      }
    })
  })

  it('refreshes the A resolver badge immediately when accepting an issue on Documento', async () => {
    let accepted = false
    stubApi({
      'GET /api/error-documents': () =>
        ok({
          summary: { count: accepted ? 0 : 1, amount: accepted ? '0.00' : '1000.00', supplierName: null },
          documents: accepted
            ? []
            : [
                errorRow({
                  id: 'doc-1',
                  supplier: { id: 'sup-1', name: 'Panadería Sol' },
                  issues: ['totals_mismatch'],
                }),
              ],
        }),
      'GET /api/documents/doc-1': () =>
        ok(
          documentDetail({
            id: 'doc-1',
            reviewStatus: accepted ? 'reviewed' : 'error',
            supplier: { id: 'sup-1', name: 'Panadería Sol', paymentTermDays: 30 },
            dueDate: '2026-12-02',
            dueDateSource: 'supplier_term',
            subtotal: '1000.00',
            total: '1250.00',
            issues: accepted ? [] : ['totals_mismatch'],
          }),
        ),
      'GET /api/suppliers': () =>
        ok(supplierList([supplierRow({ id: 'sup-1', name: 'Panadería Sol', paymentTermDays: 30 })])),
      'POST /api/documents/doc-1/issues/totals_mismatch/accept': () => {
        accepted = true
        return ok()
      },
    })

    render(
      <MemoryRouter initialEntries={['/documentos/doc-1']}>
        <Shell user={{ name: 'Ana', email: 'ana@example.com' }} onSignOut={() => {}} />
      </MemoryRouter>,
    )

    fireEvent.click(await screen.findByRole('button', { name: 'Aceptar como está' }))
    expect(await screen.findByText('Aceptado. El documento pasó a Revisado.')).toBeDefined()

    await waitFor(() => {
      const resolverLinks = screen.getAllByRole('link', { name: /A resolver/ })
      for (const link of resolverLinks) {
        expect(link.textContent).not.toContain('1')
      }
    })
  })

  it('links to /conceptos from the sidebar and mobile account sheet', async () => {
    stubApi({
      'GET /api/error-documents': () => ok({ summary: { count: 0, amount: '0.00', supplierName: null }, documents: [] }),
      'GET /api/concepts': () => ok({ concepts: [{ id: 'c-1', name: 'Bebidas', supplierCount: 0 }] }),
      'GET /api/suppliers': () => ok(supplierList([])),
    })

    render(
      <MemoryRouter initialEntries={['/']}>
        <Shell user={{ name: 'Ana', email: 'ana@example.com' }} onSignOut={() => {}} />
      </MemoryRouter>,
    )

    const sidebarLink = screen.getAllByRole('link', { name: 'Conceptos' })[0]
    expect(sidebarLink.getAttribute('href')).toBe('/conceptos')

    fireEvent.click(screen.getByRole('button', { name: 'Cuenta de Ana' }))
    const sheet = await screen.findByRole('dialog', { name: 'Tu cuenta' })
    expect(sheet.querySelector('a[href="/conceptos"]')).not.toBeNull()

    fireEvent.click(sidebarLink)
    expect(await screen.findByRole('heading', { name: 'Conceptos' })).toBeDefined()
    expect(await screen.findByText('Bebidas')).toBeDefined()
  })
})
