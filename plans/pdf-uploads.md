# Plan: Native PDF uploads (Option A)

## Goal

Allow users to upload a single supplier PDF (up to 10 pages, max 20 MiB) instead of photos, store the original `.pdf` bytes untouched, extract structured fields natively via Claude's `document` block (`application/pdf`), and view or download the PDF safely inside *Documento*.

## Out of scope

- **Mixing PDFs and photos** in the same document, or uploading more than 1 PDF per document.
- **PDFs with more than 10 pages** (`MAX_PAGES = 10`).
- **HEIC / HEIF support** (deferred to a future slice).
- **Encrypted / password-protected PDFs** (rejected at upload).
- **Server-side PDF rasterization or thumbnailing** (E5: original bytes stay untouched; *Subidas* and *A resolver* still show no thumbnails).
- **Changing photo compression settings** (`LONG_SIDE_MAX_PX = 2200`, `JPEG_QUALITY = 0.85`, `MAX_PHOTO_BYTES = 7 MiB` remain unchanged).
- **`memory.md`**: this slice fixes no review findings.

## Decisions & Deviations

Deviations from existing design/specs: none. This slice extends the upload, storage, extraction, and document-viewing flow in `system-design.md` for native PDFs per confirmed user decisions.

Confirmed product and architecture decisions:

1. **No mixing, 1 PDF per document, max 10 pages.** An upload is either **1 PDF file** (`1..10` pages) OR **1–10 image files** (`image/jpeg`, `image/png`, `image/webp`). Mixing a PDF with images or sending multiple PDFs is rejected on both client and server.
2. **Original PDF bytes untouched (E5).** The browser skips canvas re-encoding for PDFs and sends the original `File` blob; the backend stores and forwards the raw bytes as uploaded.
3. **PDF size cap (`MAX_PDF_BYTES = 20 MiB`).** Photos remain capped at `MAX_PHOTO_BYTES = 7 MiB` (`413` if larger). PDFs are capped at `MAX_PDF_BYTES = 20 * 1024 * 1024` (`20_971_520` bytes, ~26.7 MiB base64), which fits under `MAX_IMAGE_BYTES_PER_CALL = 22_000_000` in the extraction worker and Anthropic's 32 MB request limit. Multer's `fileSize` limit becomes `MAX_PDF_BYTES`, and `UploadsService` explicitly throws `PayloadTooLargeException` (`413`) for any image exceeding `MAX_PHOTO_BYTES` so existing `413` behavior for oversized photos is preserved.
4. **Schema & `document_images` invariants.** Reuse `document_images` (rather than adding a parallel table) with `width` and `height` made nullable and `page_count` (`INTEGER`, nullable) added. A single combined `CHECK` constraint couples row shape to `mime_type`:
   - Images (`image/jpeg`, `image/png`, `image/webp`): `width > 0`, `height > 0`, `page_count IS NULL`, `.jpg|.png|.webp` `storage_key`.
   - PDFs (`application/pdf`): `position = 1`, `width IS NULL`, `height IS NULL`, `page_count BETWEEN 1 AND 10`, `.pdf` `storage_key`.
   Because `@@unique([documentId, position])` exists and a PDF must have `position = 1`, plus a partial unique index `document_images_one_pdf_per_document` or `CHECK`, at most one PDF can exist per document. Existing rows satisfy the image branch with no data backfill or transformation.
5. **Backend PDF validation via `pdf-lib`.** Pure-JS `pdf-lib` (`PDFDocument.load(bytes, { ignoreEncryption: false })`) validates structure, rejects encrypted/password-protected PDFs (`EncryptedPDFError`) and corrupt/truncated PDFs, and reads `getPageCount()` (`1..10`), without native binary dependencies or modifying the buffer. Detection requires `%PDF-` magic bytes at offset 0 (client `Content-Type` and filename are ignored).
6. **Security-header-safe viewing via `pdfjs-dist` + download link.** `/api/images/:id` preserves `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, and `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox`, and nginx keeps `X-Frame-Options: DENY`. Because `sandbox` and `X-Frame-Options: DENY` forbid `<iframe>`/`<embed>`/`<object>`, *Documento* fetches `/api/images/:id` with credentials and renders each page onto `<canvas>` using a lazy-loaded `pdfjs-dist` wrapper (worker bundled via Vite `?url` from same-origin `/assets/`), alongside a `Descargar PDF` link (`<a href={imageUrl(id)} download=...>`).
7. **Anthropic native PDF extraction & prompt version bump (E4).** `buildExtractionRequest` emits `{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }` for `application/pdf` rows and `{ type: 'image', ... }` for image rows. `prompt.ts` is updated to mention PDFs and instruct the model that Argentine ARCA/AFIP multi-page PDFs containing `ORIGINAL`, `DUPLICADO`, `TRIPLICADO` copies of the same comprobante must be extracted once without duplicating `lines` or `taxes`. `PROMPT_VERSION` bumps from `'1'` to `'2'`.
8. **No binary PDF fixtures committed (`agents.md`).** The CUIT linter fails on non-UTF-8 files. All backend/frontend test PDFs (valid 1-page, multi-page, 11-page, encrypted, corrupt) are built programmatically as ASCII `Buffer`s in test helpers (`backend/test/photos.ts` or `backend/test/pdfs.ts`), with `sha256` computed at runtime.

## Interface

### Database (`backend/prisma/schema.prisma` + new migration)

- `DocumentImage`:
  - `width Int?` (nullable)
  - `height Int?` (nullable)
  - `pageCount Int? @map("page_count")` (nullable)
- Migration SQL updates constraints on `document_images`:
  - `ALTER COLUMN "width" DROP NOT NULL`, `ALTER COLUMN "height" DROP NOT NULL`, `ADD COLUMN "page_count" INTEGER`
  - Drop old `document_images_dimensions_positive`, `document_images_mime_type`, `document_images_storage_key_format`.
  - Add coupled `document_images_media_check`:
    - Image branch: `"mime_type" IN ('image/jpeg', 'image/png', 'image/webp') AND "width" > 0 AND "height" > 0 AND "page_count" IS NULL AND "storage_key" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'`
    - PDF branch: `"mime_type" = 'application/pdf' AND "position" = 1 AND "width" IS NULL AND "height" IS NULL AND "page_count" BETWEEN 1 AND 10 AND "storage_key" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'`
  - Add partial unique index `CREATE UNIQUE INDEX "document_images_one_pdf_per_document" ON "document_images"("document_id") WHERE ("mime_type" = 'application/pdf')` (or rely on `position = 1` + unique `(document_id, position)`; having a trigger or partial index for no-mixing is optional since `UploadsService` is the only writer).

### Backend API & DTO changes

1. **`FieldErrorCode`** (`backend/src/common/field-errors.ts` & `frontend/src/accounts-api.ts` & `frontend/src/labels.ts`):
   - Add `'pdf_encrypted' | 'pdf_too_many_pages' | 'pdf_invalid' | 'upload_mixed_types'`.
   - `POST /api/uploads` reports per-index field errors (`field: 'photos.${i}'`) so the existing `PAGE_FIELD` parser in `accounts-api.ts` maps them directly onto the offending uploaded file row.
2. **Backend file inspection** (`backend/src/uploads/photo.ts` + `uploads.service.ts` + `uploads.controller.ts` + `image-store.ts`):
   - `MAX_PDF_BYTES = 20 * 1024 * 1024` (exported alongside `MAX_PHOTO_BYTES` and `MAX_PAGES = 10`).
   - `inspectPhoto(bytes)` remains unchanged for images (`null` if not JPEG/PNG/WebP).
   - `inspectPdf(bytes)` (async using `pdf-lib`): returns `{ ok: true, file: PdfFile }` (`mimeType: 'application/pdf'`, `extension: 'pdf'`, `pageCount`, `sizeBytes`, `sha256`) or `{ ok: false, reason: 'not_pdf' | 'encrypted' | 'invalid' | 'too_many_pages' }`.
   - `ImageStore.newKey(extension: 'jpg' | 'png' | 'webp' | 'pdf')`.
   - `ImagesController.image`: unchanged headers (`Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox`); serves `application/pdf` via `StreamableFile`.
3. **Read DTOs**:
   - `GET /api/documents/:id` (`DocumentsService.detail` & `frontend/src/accounts-api.ts` `DocumentDetail.images`):
     - Each entry in `images`: `{ id: string; position: number; mimeType: string; pageCount: number | null }`.
   - `GET /api/uploads` (`UploadsService.list` & `UploadRow.pageCount`):
     - Compute `COALESCE((SELECT SUM(COALESCE(i.page_count, 1))::int FROM document_images i WHERE i.document_id = d.id), 0) AS page_count`, so a 3-page PDF displays `3 páginas` in *Subidas*.
4. **Extraction (`backend/src/extraction/`)**:
   - `PageImage` (`extraction-request.ts`) supports `mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf'`.
   - `buildExtractionRequest`: sends `type: 'document'` base64 block for `'application/pdf'` and `type: 'image'` base64 block for images.
   - `ExtractionWorker.MIME_TYPES`: includes `'application/pdf'`.
   - `prompt.ts`: `PROMPT_VERSION = '2'`, updated instructions covering PDFs and `ORIGINAL`/`DUPLICADO`/`TRIPLICADO` copies.

### Frontend (`frontend/src/`)

- `frontend/src/photos.ts`: add `MAX_PDF_BYTES`, `isPdfFile`, and `prepareUploadFile` (skips canvas re-encoding for PDFs, validates size `<= MAX_PDF_BYTES`, and runs injectable `inspectPdf` for page count `<= 10` & encryption check; preserves `preparePhoto` for existing image path/tests).
- `frontend/src/screens/upload-pages.ts`: track `kind: 'photo' | 'pdf'` and `pageCount: number | null` on `UploadPage`, plus new `PageProblem` kinds (`pdf_encrypted`, `pdf_too_many_pages`, `pdf_invalid`). Enforce `canUpload`: either 1 ready PDF or `1..MAX_PAGES` ready photos with no problems.
- `frontend/src/screens/Subir.tsx`:
  - `galleryInput` accepts `image/jpeg,image/png,image/webp,application/pdf,.pdf`; `cameraInput` stays `image/*`.
  - Reject mixing PDF + photos or adding files when a PDF is already queued (show clear Spanish banner/error without corrupting current list).
  - For a queued PDF, show a `PDF` badge/card with page count (once prepared) and remove action (hide/disable `+ Agregar página`, `Galería`, and ↑/↓ reorder buttons).
  - Update Spanish dropzone/offline copy so it naturally covers photos and PDFs.
- `frontend/src/pdf-viewer.ts` (lazy-loaded wrapper around `pdfjs-dist`):
  - Renders fetched PDF bytes onto canvases (1 canvas per page) and exports `inspectPdfInBrowser(file)` for `Subir`.
- `frontend/src/screens/Documento.tsx`:
  - Compute total `pageCount` across `doc.images` (`img.pageCount ?? 1`).
  - When `doc.images[0]?.mimeType === 'application/pdf'`, render `<PdfPages>` (canvas-rendered pages in `.document-pages`) + `Descargar PDF` link (`<a href={imageUrl(image.id)} download={`comprobante-${doc.id}.pdf`}>`), and label tab `PDF (${totalPages})`. Keep `Foto (${totalPages})` for images.
- `frontend/src/labels.ts`: exhaustive Spanish messages for all new `FieldErrorCode`s and PDF upload problems.

## Behaviors to test

Through the public interfaces (`POST /api/uploads`, `GET /api/uploads`, `GET /api/documents/:id`, `GET /api/images/:id`, `ExtractionWorker.runOnce`, `ExtractionCall.run`, `Subir`, `Documento`, and DB table constraints):

1. **DB constraints (`upload-tables.spec.ts`)**:
   - Accepts a valid PDF row (`mime_type = 'application/pdf'`, `position = 1`, `width = null`, `height = null`, `page_count = 3`, `<uuid>.pdf`).
   - Refuses PDF row with `width` or `height` non-null, `page_count` null/0/11, `position = 2`, or `.jpg` storage key.
   - Refuses image row with `page_count` non-null, `width`/`height` null, or `.pdf` storage key.
   - Refuses a second PDF row on the same document.
2. **Backend PDF upload & deduplication (`photo.spec.ts`, `uploads.spec.ts`, `subidas.spec.ts`)**:
   - Valid 1-page and 10-page PDFs return `201`, store original bytes untouched (`sha256` matches), queue `extraction_jobs`, write `audit_log`, and set `width = null`, `height = null`, `pageCount = N`.
   - Detects PDF from magic bytes even when `Content-Type` is `image/jpeg` or omitted.
   - Re-uploading the same PDF returns `200 { id, alreadyUploaded: true }` without writing duplicate rows or files; concurrent identical PDF uploads create only one document; soft-deleting lets the same PDF be uploaded again (`201`).
   - Rejects encrypted/password-protected PDF with `400` (`pdf_encrypted`), corrupt/truncated PDF (or 0-page PDF) with `400` (`pdf_invalid`), and 11-page PDF with `400` (`pdf_too_many_pages`), writing nothing to DB or disk.
   - Rejects mixing a PDF with an image (`[photo, pdf]` or `[pdf, photo]`) and rejects uploading 2 PDFs (`[pdf, pdf]`) with `400` (`upload_mixed_types`), writing nothing.
   - Rejects PDF over `MAX_PDF_BYTES` with `413` and still rejects photo over `MAX_PHOTO_BYTES` with `413`.
   - `GET /api/images/:id` serves PDF with `Content-Type: application/pdf`, exact `Content-Length`, `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox`, and `401` without session / `404` when soft-deleted.
   - `GET /api/uploads` returns `pageCount` equal to the PDF's `page_count` (e.g. `3` for a 3-page PDF) and `GET /api/documents/:id` includes `{ id, position, mimeType, pageCount }` in `images`.
3. **Extraction (`extraction-call.spec.ts`, `extraction-worker.spec.ts`)**:
   - `ExtractionCall.run` sends `{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }` for PDFs before the prompt text (`FakeLlm`).
   - `ExtractionWorker.runOnce` reads stored `.pdf` bytes from `ImageStore`, calls `FakeLlm`, writes extracted document/lines/taxes, and records `prompt_version = '2'` (`PROMPT_VERSION`).
   - `extraction-worker.spec.ts` / `extraction-call.spec.ts` reject unknown stored `mime_type` and respect `MAX_IMAGE_BYTES_PER_CALL`.
4. **Frontend (`photos.spec.ts`, `upload-pages.spec.ts`, `Subir.spec.tsx`, `Documento.spec.tsx`)**:
   - `prepareUploadFile` skips canvas encoding for PDFs, returns original blob untouched, and rejects >20 MiB, encrypted, corrupt, and >10-page PDFs.
   - `Subir` accepts dropping/picking a valid PDF (showing page count, disabling `+ Agregar página`/`Galería`), rejects mixing PDF + photos or adding photos after a PDF with Spanish messages, rejects unsupported formats (e.g. HEIC/GIF), and submits the original PDF blob.
   - `Documento` renders `PDF (N)` tab / `Comprobante (N páginas)` header, renders PDF pages via the mocked/lazy PDF viewer, provides a `Descargar PDF` link to `/api/images/:id`, and handles PDF render failures gracefully.

## Steps

1. **Schema & migration**: Update `backend/prisma/schema.prisma`, create and apply a hand-edited Prisma migration for `document_images` (`width`/`height` nullable, `page_count`, coupled `CHECK` constraint, `document_images_one_pdf_per_document`), run `npx prisma generate`, and expand `backend/src/uploads/upload-tables.spec.ts`.
2. **Backend PDF inspection & test helper**: Install `pdf-lib` in `backend/`, add programmatic ASCII PDF builders (valid 1/N-page, encrypted, corrupt) to `backend/test/photos.ts`, implement `inspectPdf` and `MAX_PDF_BYTES` in `backend/src/uploads/photo.ts` (or a sibling helper imported there), and test in `photo.spec.ts`.
3. **Backend upload validation, storage & read DTOs**: Update `field-errors.ts`, `image-store.ts`, `uploads.controller.ts`, `uploads.service.ts` (no mixing, max 1 PDF, size checks, `sha256` dedup, `SUM(COALESCE(page_count, 1))` in `list`), and `documents.service.ts` (`mimeType` and `pageCount` in `images`). Update `uploads.spec.ts`, `subidas.spec.ts`, and `documents.spec.ts`.
4. **Extraction worker & prompt**: Update `extraction-request.ts` (`document` block for `application/pdf`), `extraction-worker.ts`, `prompt.ts` (PDF + ARCA Original/Duplicado/Triplicado guidance, `PROMPT_VERSION = '2'`), and `scripts/extraction-test.ts` (support `.pdf` samples if present). Update `extraction-call.spec.ts` and `extraction-worker.spec.ts`.
5. **Frontend upload & PDF viewer**: Install `pdfjs-dist` in `frontend/`, add `frontend/src/pdf-viewer.ts` (lazy-loaded `pdfjs-dist` worker + page renderer + browser PDF inspector), update `accounts-api.ts`, `labels.ts`, `photos.ts`, `upload-pages.ts`, `Subir.tsx`, `Documento.tsx`, `index.css`, and `screen-test.tsx` / `document-edit.spec.ts`, and add frontend unit & screen tests (`photos.spec.ts`, `upload-pages.spec.ts`, `Subir.spec.tsx`, `Documento.spec.tsx`).
6. **System design & final verification**: Update `system-design.md` to document PDF upload, storage, native Anthropic `document` block extraction, and ARCA multi-copy prompt guidance; run backend & frontend `lint` (including `check:cuits`), `typecheck`, `test`, and `build`.

## Doors

**`one-way (execution-time)`**: **None** during implementation or automated tests (`FakeLlm` + `test/no-network.ts` block network/Anthropic calls, and tests run only against local test Postgres using programmatically generated ASCII PDFs). Note: manually running `npm run extraction:test` against real PDFs in `samples/` sends those files to Anthropic and is `one-way (execution-time)`.

- **`one-way (merge-time)`**:
  - **Database migration on `document_images`**: Makes `width`/`height` nullable, adds `page_count`, and replaces `CHECK` constraints. Existing image rows remain intact with zero backfill/mutation, but once production PDF rows exist, rolling back the migration requires removing or migrating those rows first. Human should review the migration SQL before merging.
  - **`sha256` deduplication (`UploadsService`)**: Governs duplicate document prevention (`one-way-doors.md`). Blast radius is minimized by keeping `ADVISORY_LOCKS.uploads` before the `sha256` lookup and matching non-deleted rows identically for PDFs and photos.
  - **Authenticated file endpoint (`/api/images/:id`)**: Serves raw PDFs (`one-way-doors.md`: access to documents/images). Blast radius is minimized by keeping `SessionGuard`, `deleted_at IS NULL` (D3), `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: ... sandbox`, and nginx `X-Frame-Options: DENY`, rendering PDFs inside the app via `pdfjs-dist` to `<canvas>` instead of framing them.
  - **Extraction prompt & `PROMPT_VERSION` bump (E4)**: Affects live extraction behavior for all uploaded documents once deployed. Blast radius is minimized by bumping `PROMPT_VERSION` to `'2'` for traceability and testing existing + PDF samples via `npm run extraction:test` prior to production rollout.
  - **Upload file preparation (`frontend/src/photos.ts`)**: `photos.ts` is marked a one-way door for compression settings (`agents.md`). Blast radius is minimized by leaving JPEG compression (`2200` px / `0.85`) untouched for images and bypassing compression only for verified PDFs.
- **`two-way`**:
  - UI components and copy (`Subir.tsx`, `Documento.tsx`, `labels.ts`, `index.css`), `DocumentDetail.images` DTO additions, `Subidas` `SUM(COALESCE(page_count, 1))` query, `extraction-test.ts` `.pdf` support, and `system-design.md` updates.
