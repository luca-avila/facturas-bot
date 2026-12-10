-- CreateTable
CREATE TABLE "concepts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "concepts_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "suppliers" ADD COLUMN "concept_id" UUID;

-- CreateIndex
CREATE INDEX "suppliers_concept_id_idx" ON "suppliers"("concept_id");

-- AddForeignKey
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_concept_id_fkey" FOREIGN KEY ("concept_id") REFERENCES "concepts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Added by hand: rules Prisma can't express.
ALTER TABLE "concepts" ADD CONSTRAINT "concepts_name_non_empty" CHECK ("name" = btrim("name") AND "name" <> '');
CREATE UNIQUE INDEX "concepts_name_lower_key" ON "concepts" (lower("name"));
