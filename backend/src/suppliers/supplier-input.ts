import {
  bodyWithKeys,
  bodyWithOptionalKeys,
  isStringOrNull,
  optionalText,
} from '../common/body.js';
import { isValidCuit } from '../common/cuit.js';
import { type FieldError, invalidRequest } from '../common/field-errors.js';
import { isUuid } from '../common/uuid.js';

/** A supplier as the API stores it: trimmed, with the CUIT as 11 digits. */
export interface SupplierFields {
  name: string;
  legalName: string | null;
  cuit: string | null;
  paymentTermDays: number | null;
  conceptId: string | null;
  notes: string | null;
}

const KEYS = ['name', 'legalName', 'cuit', 'paymentTermDays', 'notes'] as const;
const OPTIONAL_KEYS = ['conceptId'] as const;

export const MAX_PAYMENT_TERM_DAYS = 365;

const TERM_KEYS = ['paymentTermDays'] as const;

function isValidPaymentTermDays(days: number): boolean {
  return (
    Number.isInteger(days) && days >= 0 && days <= MAX_PAYMENT_TERM_DAYS
  );
}

/**
 * Reads a `SupplierInput` body. A missing key or a wrong JSON type is a
 * malformed request; user mistakes come back together as field errors.
 */
export function parseSupplierInput(body: unknown): SupplierFields {
  const raw = bodyWithOptionalKeys(body, KEYS, OPTIONAL_KEYS);
  const { name, legalName, cuit, paymentTermDays, notes } = raw;
  const conceptId = raw.conceptId === undefined ? null : raw.conceptId;
  if (
    typeof name !== 'string' ||
    !isStringOrNull(legalName) ||
    !isStringOrNull(cuit) ||
    !(paymentTermDays === null || typeof paymentTermDays === 'number') ||
    !isStringOrNull(conceptId) ||
    !isStringOrNull(notes)
  ) {
    throw invalidRequest();
  }

  const errors: FieldError[] = [];
  const trimmedName = name.trim();
  if (trimmedName === '') errors.push({ field: 'name', code: 'name_required' });

  const digits = cuit === null ? null : cuit.replace(/[\s-]/g, '');
  if (digits === '') errors.push({ field: 'cuit', code: 'cuit_required' });
  else if (digits !== null && !isValidCuit(digits)) {
    errors.push({ field: 'cuit', code: 'cuit_invalid' });
  }

  if (
    paymentTermDays !== null &&
    !isValidPaymentTermDays(paymentTermDays)
  ) {
    errors.push({ field: 'paymentTermDays', code: 'payment_term_invalid' });
  }

  if (conceptId !== null && !isUuid(conceptId)) {
    errors.push({ field: 'conceptId', code: 'concept_not_found' });
  }

  if (errors.length > 0) throw invalidRequest(errors);
  return {
    name: trimmedName,
    legalName: optionalText(legalName),
    cuit: digits,
    paymentTermDays,
    conceptId,
    notes: optionalText(notes),
  };
}

/** Reads `{ paymentTermDays }` for *Definir plazo* preview and save. */
export function parseTermInput(body: unknown): number {
  const raw = bodyWithKeys(body, TERM_KEYS);
  const { paymentTermDays } = raw;
  if (typeof paymentTermDays !== 'number') {
    throw invalidRequest();
  }
  if (!isValidPaymentTermDays(paymentTermDays)) {
    throw invalidRequest([
      { field: 'paymentTermDays', code: 'payment_term_invalid' },
    ]);
  }
  return paymentTermDays;
}
