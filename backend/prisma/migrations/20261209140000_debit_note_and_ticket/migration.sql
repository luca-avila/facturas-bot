-- AlterEnum
ALTER TYPE "document_type" ADD VALUE 'debit_note';
ALTER TYPE "document_type" ADD VALUE 'ticket';

-- Update invariant 1: every counted type except credit_note and opening_balance requires due_date.
ALTER TABLE "documents" DROP CONSTRAINT "documents_counted_complete";
ALTER TABLE "documents" ADD CONSTRAINT "documents_counted_complete" CHECK (
  "review_status" NOT IN ('unreviewed', 'reviewed')
  OR ("type" IS NOT NULL AND "supplier_id" IS NOT NULL AND "issue_date" IS NOT NULL AND "total" IS NOT NULL
      AND ("type" IN ('credit_note', 'opening_balance') OR "due_date" IS NOT NULL))
);
