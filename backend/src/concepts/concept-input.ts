import { bodyWithKeys } from '../common/body.js';
import { invalidRequest } from '../common/field-errors.js';

export interface ConceptFields {
  name: string;
}

const KEYS = ['name'] as const;

/** Reads `{ name }` for concept creation and rename. */
export function parseConceptInput(body: unknown): ConceptFields {
  const { name } = bodyWithKeys(body, KEYS);
  if (typeof name !== 'string') {
    throw invalidRequest();
  }
  const trimmed = name.trim();
  if (trimmed === '') {
    throw invalidRequest([{ field: 'name', code: 'name_required' }]);
  }
  return { name: trimmed };
}
