## Qué hace este cambio
Antes: solo se podían subir de 1 a 10 fotos (`image/jpeg`, `image/png`, `image/webp` de hasta 7 MiB); cualquier PDF era rechazado en *Subir* y en `POST /api/uploads`.
Ahora: se puede subir 1 PDF por documento (1–10 páginas, hasta 20 MiB, sin mezclarlo con fotos), guardando los bytes originales, extrayendo los campos de forma nativa con Claude y viéndolo o descargándolo en *Documento*.

## Cómo funciona
1. En el navegador, si el archivo es PDF, se omite la recompresión en `<canvas>` y se valida tamaño (`<= 20 MiB`), cabecera `%PDF-`, ausencia de clave y páginas (`1..10`) con `pdfjs-dist` bajo demanda: `prepareUploadFile` (`frontend/src/photos.ts`), `inspectPdfInBrowser` (`frontend/src/pdf-viewer.ts`), `Subir` (`frontend/src/screens/Subir.tsx`).
2. El servidor ignora `Content-Type` y extensión del cliente: detecta PDF por los bytes mágicos `%PDF-`, aplica el tope de 7 MiB a fotos o 20 MiB a PDF (`413`), rechaza mezclas o múltiples PDFs (`upload_mixed_types`), y valida estructura, cifrado y páginas (`1..10`) con `pdf-lib`: `inspectPages` (`backend/src/uploads/uploads.service.ts`), `inspectPdf` (`backend/src/uploads/photo.ts`).
3. Bajo el advisory lock `ADVISORY_LOCKS.uploads` (lock transaccional de Postgres que serializa la búsqueda de duplicados), consulta `sha256` en documentos no borrados (`200 { id, alreadyUploaded: true }` si coincide); si es nuevo, escribe `<uuid>.pdf` en `UPLOAD_DIR` y crea el documento, `document_images` (`width`/`height` nulos, `page_count = N`) y `extraction_jobs`: `UploadsService.upload` (`backend/src/uploads/uploads.service.ts`), `ImageStore` (`backend/src/uploads/image-store.ts`).
4. *Subidas* suma `COALESCE(page_count, 1)` por documento y *Documento* recibe `mimeType` y `pageCount` en `images`; el worker lee el `.pdf` del disco y envía un bloque `document` base64 antes del prompt (`PROMPT_VERSION = '2'`, con guía para no duplicar copias `ORIGINAL`/`DUPLICADO`/`TRIPLICADO` de ARCA): `UploadsService.list` (`backend/src/uploads/uploads.service.ts`), `DocumentsService.detail` (`backend/src/documents/documents.service.ts`), `buildExtractionRequest` (`backend/src/extraction/extraction-request.ts`), `PROMPT` (`backend/src/extraction/prompt.ts`).
5. `/api/images/:id` sirve el PDF autenticado con `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff` y CSP `sandbox`; como `X-Frame-Options: DENY` impide `<iframe>`/`<embed>`, *Documento* descarga los bytes, renderiza cada página en `<canvas>` cancelando renders previos en curso y muestra `Descargar PDF`: `ImagesController.image` (`backend/src/uploads/images.controller.ts`), `PdfPages`/`PdfCanvasPage` (`frontend/src/screens/Documento.tsx`), `loadPdf` (`frontend/src/pdf-viewer.ts`).

## Decisiones que tomó el código
- Reutilizar `document_images` con `width`/`height` anulables, `page_count`, un `CHECK` acoplado e índice único parcial en lugar de crear una tabla nueva; evita duplicar almacenamiento y deduplicación sin migrar filas previas.
- Subir el tope de Multer a `MAX_PDF_BYTES` (20 MiB) y validar `MAX_PHOTO_BYTES` (7 MiB) en `UploadsService`, manteniendo el `413` para fotos de más de 7 MiB.
- Renderizar páginas en `<canvas>` vía `pdfjs-dist` con descarga directa en lugar de relajar `X-Frame-Options: DENY` o el CSP `sandbox` del endpoint de archivos.

## Qué prueban los tests
- Restricciones de Postgres: acepta PDF válido (`1..10` páginas, `position = 1`), rechaza dimensiones en PDF, `page_count` inválido, `position = 2`, segundo PDF en el mismo documento y cruce de extensiones (`upload-tables.spec.ts`).
- Subida, deduplicación y lectura: alta de PDF 1 y 10 páginas sin modificar bytes, detección por magic bytes, deduplicación `200`, concurrencia, re-subida tras borrado lógico, errores `400` (`pdf_encrypted`, `pdf_invalid`, `pdf_too_many_pages`, `upload_mixed_types`), `413` >20 MiB y >7 MiB en fotos, headers de `/api/images/:id` y `pageCount` en *Subidas* y *Documento* (`photo.spec.ts`, `uploads.spec.ts`, `subidas.spec.ts`, `documents.spec.ts`).
- Extracción: bloque `document` `application/pdf` antes del prompt, `prompt_version = '2'`, rechazo de `mime_type` desconocido y tope `MAX_IMAGE_BYTES_PER_CALL` (`extraction-call.spec.ts`, `extraction-worker.spec.ts`).
- Frontend: omisión de compresión en PDFs, rechazo de mezcla/tamaño/cifrado/páginas en `Subir`, pestaña `PDF (N)`, vista dividida, `Descargar PDF` y cancelación de renders (`photos.spec.ts`, `upload-pages.spec.ts`, `Subir.spec.tsx`, `Documento.spec.tsx`, `pdf-viewer.spec.ts`).
- Sin cubrir: renderizado real con `pdfjs-dist` en navegador (probado con mocks) y extracción real contra Anthropic sobre PDFs multi-copia de `samples/` (requiere correr `npm run extraction:test` manualmente).
- Nota de revisión: se corrigió en `PdfCanvasPage`/`loadPdf` la cancelación y serialización de renders concurrentes sobre el mismo `<canvas>` (que rompía en React `<StrictMode>`) y la salida temprana tras `fetch` abortado en `PdfPages` (`memory.md`).

## Cómo probarlo a mano
1. Aplicar la migración en backend (`npx prisma migrate deploy`) y levantar backend, worker y frontend.
2. En *Subir*, elegir un PDF (1–10 páginas) y comprobar que muestra su conteo de páginas, oculta `+ Agregar página`/`Galería` y rechaza mezclarlo con fotos.
3. Subirlo, verificar en *Subidas* el conteo de páginas y abrir *Documento* para revisar el render en `<canvas>`, `Descargar PDF` y que no duplique ítems si el PDF trae `ORIGINAL`/`DUPLICADO`.

## Merge danger
- Door: one-way; aunque no transforma filas existentes, la migración en `document_images` vuelve anulables `width`/`height` y agrega `page_count` (revertir con PDFs ya cargados exige migrar o borrar esas filas), y toca deduplicación por `sha256`, `/api/images/:id`, `photos.ts` y `PROMPT_VERSION = '2'`.
- Blast radius: un fallo en validación/deduplicación permitiría documentos duplicados con deuda inflada o bloquearía subidas, y el cambio en `prompt.ts` impacta la extracción de todas las facturas nuevas del restaurante.
- Look closely at:
  - `backend/prisma/migrations/20261208181914_document_images_pdf/migration.sql`: confirmar que `document_images_media_check` y el índice único parcial coincidan con los datos actuales de producción.
  - `backend/src/uploads/uploads.service.ts` (`UploadsService.upload`, `inspectPages`): verificar el advisory lock antes del lookup por `sha256` y el rechazo `413` >7 MiB en fotos.
  - `backend/src/uploads/images.controller.ts` (`ImagesController.image`): comprobar que conserva `SessionGuard`, filtro `deleted_at IS NULL` y headers `sandbox`/`no-store`/`nosniff`.
  - `backend/src/extraction/prompt.ts` (`PROMPT`, `PROMPT_VERSION`): revisar la instrucción de copias ARCA y validar con `extraction:test` antes de desplegar.
  - `frontend/src/photos.ts` (`prepareUploadFile`): confirmar que las fotos siguen usando `preparePhoto` (`2200` px / `0.85`).
- Open questions:
  - En PDFs protegidos solo con contraseña de propietario (se abren sin clave de usuario pero restringen edición/impresión), `pdfjs-dist` los acepta en el navegador y `pdf-lib` (`ignoreEncryption: false`) los rechaza al subir con `pdf_encrypted`; definir si se mantiene ese rechazo en backend o se unifica en cliente.
