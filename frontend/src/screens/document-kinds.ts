import type { DocumentType } from '../accounts-api'

export const FISCAL_LETTERS = ['A', 'B', 'C', 'M', 'E'] as const

export interface DocumentKindOption {
  key: string
  type: DocumentType
  letter: string | null
  label: string
}

/** True for document types whose due date follows the supplier's payment term. */
export function typeUsesSupplierTerm(type: DocumentType): boolean {
  return type === 'invoice' || type === 'delivery_note' || type === 'debit_note' || type === 'ticket'
}

/** True for fiscal document types that admit a letter (A, B, C, M, E). */
export function typeAllowsLetter(type: DocumentType): boolean {
  return type === 'invoice' || type === 'credit_note' || type === 'debit_note'
}

/** Keeps only valid fiscal letters on types that allow them; returns null otherwise. */
export function normalizeLetterForType(type: DocumentType, letter: string | null): string | null {
  if (letter === null || !typeAllowsLetter(type)) return null
  return (FISCAL_LETTERS as readonly string[]).includes(letter) ? letter : null
}

/** Stable select value encoding `(type, letter)` after normalizing invalid combinations. */
export function documentKindKey(type: DocumentType, letter: string | null): string {
  const normalized = normalizeLetterForType(type, letter)
  return normalized === null ? type : `${type}:${normalized}`
}

/** Decodes a select value produced by `documentKindKey`. */
export function parseDocumentKindKey(key: string): { type: DocumentType; letter: string | null } {
  const separator = key.indexOf(':')
  if (separator === -1) {
    return { type: key as DocumentType, letter: null }
  }
  const type = key.slice(0, separator) as DocumentType
  const letter = key.slice(separator + 1)
  return { type, letter: normalizeLetterForType(type, letter) }
}

const BASE_KIND_OPTIONS: readonly DocumentKindOption[] = [
  ...FISCAL_LETTERS.map((letter) => ({
    key: `invoice:${letter}`,
    type: 'invoice' as const,
    letter,
    label: `Factura ${letter}`,
  })),
  { key: 'ticket', type: 'ticket', letter: null, label: 'Ticket' },
  { key: 'credit_note', type: 'credit_note', letter: null, label: 'Nota de crédito' },
  ...FISCAL_LETTERS.map((letter) => ({
    key: `credit_note:${letter}`,
    type: 'credit_note' as const,
    letter,
    label: `Nota de crédito ${letter}`,
  })),
  { key: 'debit_note', type: 'debit_note', letter: null, label: 'Nota de débito' },
  ...FISCAL_LETTERS.map((letter) => ({
    key: `debit_note:${letter}`,
    type: 'debit_note' as const,
    letter,
    label: `Nota de débito ${letter}`,
  })),
  { key: 'delivery_note', type: 'delivery_note', letter: null, label: 'Remito' },
]

/**
 * Ordered dropdown options matching the client's comprobante list.
 * Includes a fallback `Factura (sin letra)` entry only when displaying an existing
 * invoice whose letter is null (for example from an unreadable OCR header).
 */
export function documentKindOptions(options: {
  includeOpeningBalance: boolean
  current?: { type: DocumentType; letter: string | null }
}): DocumentKindOption[] {
  const result = [...BASE_KIND_OPTIONS]
  if (
    options.current?.type === 'invoice' &&
    normalizeLetterForType(options.current.type, options.current.letter) === null
  ) {
    const firstNonInvoiceIndex = result.findIndex((opt) => opt.type !== 'invoice')
    result.splice(firstNonInvoiceIndex, 0, {
      key: 'invoice',
      type: 'invoice',
      letter: null,
      label: 'Factura (sin letra)',
    })
  }
  if (options.includeOpeningBalance) {
    result.push({
      key: 'opening_balance',
      type: 'opening_balance',
      letter: null,
      label: 'Saldo inicial',
    })
  }
  return result
}
