-- AlterTable
ALTER TABLE "document_images" ADD COLUMN     "page_count" INTEGER,
ALTER COLUMN "width" DROP NOT NULL,
ALTER COLUMN "height" DROP NOT NULL;

-- Added by hand: couple media metadata constraints to mime_type (images vs. PDFs).
ALTER TABLE "document_images" DROP CONSTRAINT "document_images_dimensions_positive";
ALTER TABLE "document_images" DROP CONSTRAINT "document_images_mime_type";
ALTER TABLE "document_images" DROP CONSTRAINT "document_images_storage_key_format";

ALTER TABLE "document_images" ADD CONSTRAINT "document_images_media_check" CHECK (
  (
    "mime_type" IN ('image/jpeg', 'image/png', 'image/webp')
    AND "width" IS NOT NULL AND "width" > 0
    AND "height" IS NOT NULL AND "height" > 0
    AND "page_count" IS NULL
    AND "storage_key" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'
  ) OR (
    "mime_type" = 'application/pdf'
    AND "position" = 1
    AND "width" IS NULL
    AND "height" IS NULL
    AND "page_count" IS NOT NULL AND "page_count" BETWEEN 1 AND 10
    AND "storage_key" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'
  )
);

CREATE UNIQUE INDEX "document_images_one_pdf_per_document" ON "document_images"("document_id") WHERE ("mime_type" = 'application/pdf');
