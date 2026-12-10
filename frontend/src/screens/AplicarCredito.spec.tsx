import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { SupplierAccount } from '../accounts-api'
import AplicarCredito from './AplicarCredito'
import { ok, renderAt, stubApi } from './screen-test'

function supplierWithCredit(): SupplierAccount {
  return {
    id: 'sup-1',
    name: 'Panadería Sol',
    legalName: null,
    cuit: '30000000015',
    paymentTermDays: 30,
    concept: null,
    notes: null,
    notDue: '0.00',
    overdue: '0.00',
    credit: '40000.00',
    balance: '-40000.00',
    today: '2026-11-26',
    documents: [],
    payments: [
      {
        id: 'pay-1',
        amount: '40000.00',
        paidOn: '2026-11-26',
        valueDate: null,
        method: 'transfer',
        reference: null,
        createdByName: 'Ana',
        unapplied: '40000.00',
        status: 'available',
      },
    ],
  }
}

describe('AplicarCredito', () => {
  it('hides nothing_to_apply error and Aplicar button when there are no unpaid documents', async () => {
    stubApi({
      'GET /api/suppliers/sup-1': () => ok(supplierWithCredit()),
      'POST /api/applications/preview': () =>
        ok({
          available: '40000.00',
          applied: '0.00',
          unapplied: '40000.00',
          excess: '0.00',
          rows: [],
          errors: [{ field: 'applications', code: 'nothing_to_apply' }],
        }),
    })

    renderAt(<AplicarCredito />, '/proveedores/:id/aplicar-credito', '/proveedores/sup-1/aplicar-credito')

    expect(await screen.findByText('No hay documentos con saldo para aplicar el crédito.')).toBeDefined()
    expect(screen.getByRole('link', { name: 'Volver al proveedor' }).getAttribute('href')).toBe('/proveedores/sup-1')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Aplicar' })).toBeNull()
  })
})
