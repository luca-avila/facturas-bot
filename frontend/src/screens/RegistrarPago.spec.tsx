import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import RegistrarPago from './RegistrarPago'
import { ok, renderAt, stubApi, supplierList, supplierRow } from './screen-test'

describe('RegistrarPago', () => {
  it('validates paidOn and eCheq valueDate on Step 1 before advancing to Reparto', async () => {
    let previewCalls = 0
    stubApi({
      'GET /api/suppliers': () =>
        ok(supplierList([supplierRow({ id: 'sup-1', name: 'Panadería Sol', paymentTermDays: 30 })])),
      'POST /api/applications/preview': () => {
        previewCalls += 1
        return ok({
          available: '50000.00',
          applied: '0.00',
          unapplied: '50000.00',
          excess: '0.00',
          rows: [],
          errors: [],
        })
      },
    })

    renderAt(<RegistrarPago />, '/pagos/nuevo', '/pagos/nuevo?proveedor=sup-1')
    await screen.findByRole('option', { name: 'Panadería Sol' })

    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '50.000,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'eCheq' }))
    fireEvent.change(screen.getByLabelText('Fecha de pago'), { target: { value: '31/02/2026' } })
    fireEvent.change(screen.getByLabelText('Fecha de cobro'), { target: { value: '30/02/2026' } })
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente: repartir' }))

    expect(await screen.findByText('Ingresá una fecha de pago válida.')).toBeDefined()
    expect(screen.getByText('Ingresá una fecha de cobro válida.')).toBeDefined()
    expect(screen.getByText('1 de 2')).toBeDefined()
    expect(previewCalls).toBe(0)

    fireEvent.change(screen.getByLabelText('Fecha de pago'), { target: { value: '27/11/2026' } })
    fireEvent.change(screen.getByLabelText('Fecha de cobro'), { target: { value: '15/12/2026' } })
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente: repartir' }))

    expect(await screen.findByText('2 de 2')).toBeDefined()
    expect(previewCalls).toBe(1)
  })
})
