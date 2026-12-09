import { describe, expect, it } from 'vitest'
import {
  documentKindKey,
  documentKindOptions,
  normalizeLetterForType,
  parseDocumentKindKey,
  typeAllowsLetter,
  typeUsesSupplierTerm,
} from './document-kinds'

describe('document-kinds', () => {
  it('lists all comprobante options in the client order with and without opening_balance', () => {
    const uploadLabels = documentKindOptions({ includeOpeningBalance: false }).map((opt) => opt.label)
    expect(uploadLabels).toEqual([
      'Factura A',
      'Factura B',
      'Factura C',
      'Factura M',
      'Factura E',
      'Ticket',
      'Nota de crédito',
      'Nota de crédito A',
      'Nota de crédito B',
      'Nota de crédito C',
      'Nota de crédito M',
      'Nota de crédito E',
      'Nota de débito',
      'Nota de débito A',
      'Nota de débito B',
      'Nota de débito C',
      'Nota de débito M',
      'Nota de débito E',
      'Remito',
    ])

    const manualLabels = documentKindOptions({ includeOpeningBalance: true }).map((opt) => opt.label)
    expect(manualLabels).toEqual([...uploadLabels, 'Saldo inicial'])
  })

  it('adds Factura (sin letra) only when displaying an existing invoice with null or invalid letter', () => {
    const withNullInvoice = documentKindOptions({
      includeOpeningBalance: false,
      current: { type: 'invoice', letter: null },
    })
    expect(withNullInvoice.find((opt) => opt.key === 'invoice')?.label).toBe('Factura (sin letra)')

    const withInvoiceA = documentKindOptions({
      includeOpeningBalance: false,
      current: { type: 'invoice', letter: 'A' },
    })
    expect(withInvoiceA.some((opt) => opt.key === 'invoice')).toBe(false)
  })

  it('normalizes letters by type, clearing legacy X and non-fiscal types', () => {
    expect(normalizeLetterForType('invoice', 'E')).toBe('E')
    expect(normalizeLetterForType('invoice', 'X')).toBeNull()
    expect(normalizeLetterForType('delivery_note', 'X')).toBeNull()
    expect(normalizeLetterForType('delivery_note', 'A')).toBeNull()
    expect(normalizeLetterForType('ticket', 'A')).toBeNull()
    expect(normalizeLetterForType('opening_balance', 'A')).toBeNull()
    expect(normalizeLetterForType('credit_note', 'B')).toBe('B')
    expect(normalizeLetterForType('debit_note', null)).toBeNull()
  })

  it('round-trips documentKindKey and parseDocumentKindKey', () => {
    for (const option of documentKindOptions({ includeOpeningBalance: true })) {
      const key = documentKindKey(option.type, option.letter)
      expect(key).toBe(option.key)
      expect(parseDocumentKindKey(key)).toEqual({ type: option.type, letter: option.letter })
    }
    expect(documentKindKey('delivery_note', 'X')).toBe('delivery_note')
  })

  it('classifies types that use supplier term and allow letters', () => {
    expect(typeUsesSupplierTerm('invoice')).toBe(true)
    expect(typeUsesSupplierTerm('delivery_note')).toBe(true)
    expect(typeUsesSupplierTerm('debit_note')).toBe(true)
    expect(typeUsesSupplierTerm('ticket')).toBe(true)
    expect(typeUsesSupplierTerm('credit_note')).toBe(false)
    expect(typeUsesSupplierTerm('opening_balance')).toBe(false)

    expect(typeAllowsLetter('invoice')).toBe(true)
    expect(typeAllowsLetter('credit_note')).toBe(true)
    expect(typeAllowsLetter('debit_note')).toBe(true)
    expect(typeAllowsLetter('delivery_note')).toBe(false)
    expect(typeAllowsLetter('ticket')).toBe(false)
    expect(typeAllowsLetter('opening_balance')).toBe(false)
  })
})
