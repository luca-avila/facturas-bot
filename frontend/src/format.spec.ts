import { describe, expect, it } from 'vitest'
import {
  documentTitle,
  formatCredit,
  formatCuit,
  formatDate,
  formatAmountInput,
  formatDecimal,
  formatDueIn,
  formatMoney,
  formatPageCount,
  isIsoDate,
  parseAmountInput,
  parseDateInput,
} from './format'

const NBSP = ' '

describe('formatMoney', () => {
  it.each([
    ['599280.50', `$${NBSP}599.280,50`],
    ['-15000.00', `−${NBSP}$${NBSP}15.000,00`],
    ['0.00', `$${NBSP}0,00`],
    ['999.99', `$${NBSP}999,99`],
    ['1000.00', `$${NBSP}1.000,00`],
    ['999999999999.99', `$${NBSP}999.999.999.999,99`],
  ])('formats %s as %j', (amount, expected) => {
    expect(formatMoney(amount)).toBe(expected)
  })

  it.each(['1.5', '1', '', '1,50', 'abc', '1.505', '+1.00'])('throws on %j', (amount) => {
    expect(() => formatMoney(amount)).toThrow()
  })
})

describe('formatAmountInput', () => {
  it.each([
    ['86900.50', '86.900,50'],
    ['0.00', '0,00'],
    ['1000000.00', '1.000.000,00'],
  ])('formats %s as %j', (amount, expected) => {
    expect(formatAmountInput(amount)).toBe(expected)
  })

  it('reads back as the same amount', () => {
    expect(parseAmountInput(formatAmountInput('86900.50'))).toBe('86900.50')
  })

  it.each(['1.5', '', '1,50', 'abc'])('throws on %j', (amount) => {
    expect(() => formatAmountInput(amount)).toThrow()
  })
})

describe('formatCredit', () => {
  it('shows no credit as $ 0,00', () => {
    expect(formatCredit('0.00')).toBe(`$${NBSP}0,00`)
  })

  it('shows a credit as subtracted', () => {
    expect(formatCredit('15000.00')).toBe(`−${NBSP}$${NBSP}15.000,00`)
  })
})

describe('parseAmountInput', () => {
  it.each([
    ['86.900,50', '86900.50'],
    ['86900,5', '86900.5'],
    ['$ 1.500', '1500'],
    ['  $86.900,50  ', '86900.50'],
    ['1500', '1500'],
    ['0', '0'],
    ['1.234.567,89', '1234567.89'],
  ])('reads %j as %j', (text, expected) => {
    expect(parseAmountInput(text)).toBe(expected)
  })

  it.each(['86900.50', '8.69.00', '-5', '1,505', 'abc', '12a', '', '   ', '$', '1.5000', ',50'])(
    'rejects %j',
    (text) => {
      expect(parseAmountInput(text)).toBeNull()
    },
  )
})

describe('formatDate', () => {
  it('turns 2026-10-01 into 01/10/2026', () => {
    expect(formatDate('2026-10-01')).toBe('01/10/2026')
  })
})

describe('parseDateInput', () => {
  it.each([
    ['08/10/2026', '2026-10-08'],
    ['8/10/2026', '2026-10-08'],
    ['08-10-2026', '2026-10-08'],
    ['8-1-2026', '2026-01-08'],
    ['  27/11/2026  ', '2026-11-27'],
    ['2026-10-08', '2026-10-08'],
    ['29/02/2024', '2024-02-29'],
  ])('parses %j as %j', (text, expected) => {
    expect(parseDateInput(text)).toBe(expected)
  })

  it.each(['', '   ', '29/02/2026', '31/04/2026', '00/10/2026', '08/13/2026', '08/10/26', 'abc'])(
    'rejects %j',
    (text) => {
      expect(parseDateInput(text)).toBeNull()
    },
  )
})

describe('isIsoDate', () => {
  it('recognizes valid ISO calendar dates', () => {
    expect(isIsoDate('2026-10-08')).toBe(true)
    expect(isIsoDate('2024-02-29')).toBe(true)
    expect(isIsoDate('2026-02-29')).toBe(false)
    expect(isIsoDate('08/10/2026')).toBe(false)
    expect(isIsoDate('')).toBe(false)
  })
})

describe('formatDueIn', () => {
  it.each([
    [0, 'hoy'],
    [1, 'en 1 día'],
    [8, 'en 8 días'],
    [-1, 'hace 1 día'],
    [-42, 'hace 42 días'],
  ])('formats %i as %j', (days, expected) => {
    expect(formatDueIn(days)).toBe(expected)
  })
})

describe('formatCuit', () => {
  it('adds the hyphens', () => {
    expect(formatCuit('30000000015')).toBe('30-00000001-5')
  })
})

describe('documentTitle', () => {
  it('joins the type, letter and number', () => {
    expect(documentTitle({ type: 'invoice', letter: 'A', number: '0003-00012345' })).toBe('Factura A 0003-00012345')
  })

  it('says s/n when there is no number', () => {
    expect(documentTitle({ type: 'delivery_note', letter: null, number: null })).toBe('Remito s/n')
  })

  it('says Saldo inicial for an opening balance', () => {
    expect(documentTitle({ type: 'opening_balance', letter: null, number: null })).toBe('Saldo inicial')
  })

  it('names a credit note', () => {
    expect(documentTitle({ type: 'credit_note', letter: 'B', number: '0001-00000042' })).toBe(
      'Nota de crédito B 0001-00000042',
    )
  })

  it('names a debit note and a ticket', () => {
    expect(documentTitle({ type: 'debit_note', letter: 'E', number: '0001-00000010' })).toBe(
      'Nota de débito E 0001-00000010',
    )
    expect(documentTitle({ type: 'debit_note', letter: null, number: '0001-00000010' })).toBe(
      'Nota de débito 0001-00000010',
    )
    expect(documentTitle({ type: 'ticket', letter: null, number: '0001-00000020' })).toBe('Ticket 0001-00000020')
    expect(documentTitle({ type: 'ticket', letter: null, number: null })).toBe('Ticket s/n')
  })
})

describe('formatPageCount', () => {
  it.each([
    [1, '1 página'],
    [2, '2 páginas'],
  ])('formats %i as %j', (n, expected) => {
    expect(formatPageCount(n)).toBe(expected)
  })
})

describe('formatDecimal', () => {
  it.each<[string, number, string]>([
    ['4.000', 0, '4'],
    ['2.500', 0, '2,5'],
    ['6198.3500', 2, '6.198,35'],
    ['21.00', 0, '21'],
    ['-1.50', 0, '−1,5'],
    ['6611.5640', 2, '6.611,564'],
    ['12', 2, '12,00'],
    ['0.000', 0, '0'],
  ])('formats %j with %i decimals as %j', (value, minDecimals, expected) => {
    expect(formatDecimal(value, minDecimals)).toBe(expected)
  })

  it.each(['1,5', 'abc', '', '1.', '.5', '+1'])('throws on %j', (value) => {
    expect(() => formatDecimal(value, 0)).toThrow()
  })
})
