import { BadRequestException, ConflictException } from '@nestjs/common';

/** Every code a field error can carry. The frontend maps each one to Spanish. */
export type FieldErrorCode =
  | 'name_required'
  | 'concept_taken'
  | 'concept_not_found'
  | 'cuit_required'
  | 'cuit_invalid'
  | 'cuit_taken'
  | 'payment_term_invalid'
  | 'supplier_required'
  | 'number_invalid'
  | 'issue_date_invalid'
  | 'due_date_invalid'
  | 'due_date_required'
  | 'due_date_before_issue'
  | 'subtotal_invalid'
  | 'total_invalid'
  | 'duplicate_number'
  | 'duplicate_suspected'
  | 'totals_mismatch'
  | 'lines_mismatch'
  | 'wrong_recipient'
  | 'issue_not_acceptable'
  | 'not_editable'
  | 'amount_invalid'
  | 'paid_on_invalid'
  | 'value_date_invalid'
  | 'application_amount_invalid'
  | 'exceeds_remaining'
  | 'exceeds_source'
  | 'nothing_to_apply'
  | 'not_applicable'
  | 'remaining_changed'
  | 'document_has_applications'
  | 'photo_type_invalid'
  | 'photo_repeated'
  | 'photo_in_other_document'
  | 'pdf_encrypted'
  | 'pdf_too_many_pages'
  | 'pdf_invalid'
  | 'upload_mixed_types';

export interface FieldError {
  field: string;
  code: FieldErrorCode;
  documentId?: string;
}

/** 400 `{ errors }`. With no errors, it means a malformed request. */
export function invalidRequest(errors: FieldError[] = []): BadRequestException {
  return new BadRequestException({ errors });
}

/** 409 `{ errors }`, for a value that clashes with a stored row. */
export function conflict(errors: FieldError[]): ConflictException {
  return new ConflictException({ errors });
}
