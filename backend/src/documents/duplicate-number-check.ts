import { Injectable } from '@nestjs/common';
import { type DocumentType, Prisma } from '../generated/prisma/client.js';

/** Another document with the same counted identity, excluding `documentId` if provided. */
export interface DuplicateNumberQuery {
  documentId: string | null;
  supplierId: string;
  type: Exclude<DocumentType, 'opening_balance'>;
  letter: string | null;
  numberNormalized: string;
}

/**
 * Invariant 7's set, checked before the write: another document of the same
 * supplier, type, letter and number that isn't deleted and counts. The
 * unique index `documents_number_unique` still decides in the end. A
 * provider of its own only so a spec can make it miss.
 */
@Injectable()
export class DuplicateNumberCheck {
  async exists(
    tx: Prisma.TransactionClient,
    query: DuplicateNumberQuery,
  ): Promise<boolean> {
    const idFilter =
      query.documentId === null
        ? Prisma.empty
        : Prisma.sql`AND id <> ${query.documentId}::uuid`;
    const [row] = await tx.$queryRaw<{ exists: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM documents
        WHERE supplier_id = ${query.supplierId}::uuid
          AND type = ${query.type}::document_type
          AND letter IS NOT DISTINCT FROM ${query.letter}
          AND number_normalized = ${query.numberNormalized}
          AND deleted_at IS NULL
          AND review_status IN ('unreviewed', 'reviewed')
          ${idFilter}
      ) AS exists`;
    return row.exists;
  }
}
