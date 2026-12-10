import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { SupplierAccount } from '../accounts-api'
import Proveedor from './Proveedor'
import { ok, renderAt, stubApi } from './screen-test'

function supplierAccount(concept: SupplierAccount['concept'] = null): SupplierAccount {
  return {
    id: 'sup-1',
    name: 'Panadería Sol',
    legalName: null,
    cuit: '30000000015',
    paymentTermDays: 30,
    concept,
    notes: null,
    notDue: '10000.00',
    overdue: '5000.00',
    credit: '3000.00',
    balance: '12000.00',
    today: '2026-11-26',
    documents: [
      {
        id: 'doc-open',
        type: 'invoice',
        letter: 'A',
        number: '0001-00000001',
        issueDate: '2026-10-01',
        dueDate: '2026-10-31',
        total: '5000.00',
        reviewStatus: 'reviewed',
        status: 'overdue',
        remaining: '5000.00',
        partial: false,
        daysToDue: -26,
      },
      {
        id: 'doc-partial',
        type: 'invoice',
        letter: 'A',
        number: '0001-00000002',
        issueDate: '2026-11-10',
        dueDate: '2026-12-10',
        total: '15000.00',
        reviewStatus: 'reviewed',
        status: 'pending',
        remaining: '10000.00',
        partial: true,
        daysToDue: 14,
      },
      {
        id: 'doc-paid',
        type: 'invoice',
        letter: 'A',
        number: '0001-00000003',
        issueDate: '2026-10-01',
        dueDate: '2026-10-31',
        total: '4000.00',
        reviewStatus: 'reviewed',
        status: 'paid',
        remaining: '0.00',
        partial: false,
        daysToDue: -26,
      },
      {
        id: 'doc-nc-partial',
        type: 'credit_note',
        letter: 'A',
        number: '0001-00000004',
        issueDate: '2026-11-05',
        dueDate: null,
        total: '5000.00',
        reviewStatus: 'reviewed',
        status: 'available',
        remaining: '3000.00',
        partial: true,
        daysToDue: null,
      },
      {
        id: 'doc-nc-applied',
        type: 'credit_note',
        letter: 'A',
        number: '0001-00000005',
        issueDate: '2026-11-01',
        dueDate: null,
        total: '2000.00',
        reviewStatus: 'reviewed',
        status: 'applied',
        remaining: '0.00',
        partial: false,
        daysToDue: null,
      },
    ],
    payments: [],
  }
}

describe('Proveedor', () => {
  it('hides Descartar on paid, applied, and partial documents and uses inline confirmation for unapplied ones', async () => {
    let deletedId: string | null = null
    stubApi({
      'GET /api/suppliers/sup-1': () => {
        const account = supplierAccount()
        return ok({
          ...account,
          documents: account.documents.filter((doc) => doc.id !== deletedId),
        })
      },
      'DELETE /api/documents/doc-open': () => {
        deletedId = 'doc-open'
        return ok()
      },
    })

    renderAt(<Proveedor />, '/proveedores/:id', '/proveedores/sup-1')
    expect(await screen.findByText('Factura A 0001-00000001')).toBeDefined()

    // In Con saldo: doc-open (unapplied), doc-partial (partial), doc-nc-partial (partial).
    // Only doc-open can be discarded.
    expect(screen.getAllByRole('button', { name: 'Descartar' })).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    expect(await screen.findByText('¿Descartar Factura A 0001-00000001? Deja de contar en el saldo del proveedor.')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('button', { name: 'Confirmar descarte' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar descarte' }))
    expect(await screen.findByText('Documentos (4)')).toBeDefined()

    // Switch to Pagado: neither paid invoice nor applied credit note shows Descartar.
    fireEvent.click(screen.getByRole('button', { name: 'Pagado' }))
    expect(await screen.findByText('Factura A 0001-00000003')).toBeDefined()
    expect(screen.getByText('Nota de crédito A 0001-00000005')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Descartar' })).toBeNull()
  })

  it('renders the assigned concept or Sin concepto fallback with an edit link', async () => {
    let assigned: SupplierAccount['concept'] = { id: 'c-1', name: 'Panificados' }
    stubApi({
      'GET /api/suppliers/sup-1': () => ok(supplierAccount(assigned)),
    })

    const first = renderAt(<Proveedor />, '/proveedores/:id', '/proveedores/sup-1')
    expect(await screen.findByText('Panificados')).toBeDefined()
    expect(screen.queryByText(/Sin concepto/)).toBeNull()
    first.unmount()

    assigned = null
    renderAt(<Proveedor />, '/proveedores/:id', '/proveedores/sup-1')
    expect(await screen.findByText(/Sin concepto/)).toBeDefined()
    expect(screen.getByRole('link', { name: 'Asignar' }).getAttribute('href')).toBe('/proveedores/sup-1/editar')
  })
})
