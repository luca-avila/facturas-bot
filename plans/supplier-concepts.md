# Plan: Supplier concepts (*Conceptos*)

## Goal

Allow users to create, rename, and delete customizable *conceptos* and assign up to one optional *concepto* per supplier—either inline while creating/editing a supplier or from a dedicated *Conceptos* screen—and display, search, filter, and sort suppliers by *concepto* in *Resumen* and *Proveedor*.

## Out of scope

- **Multiple *conceptos* per supplier** (one optional `concept_id` per supplier is the intended model).
- **Per-document or per-line *conceptos*** (documents inherit no separate concept field; grouping is at the supplier level).
- **Automatic *concepto* assignment during extraction** (suppliers auto-created from a CUIT start with `concept_id = null` and can be assigned one later).
- **Adding a 6th tab to `.mobile-bottom-nav`** (the bottom bar keeps its 5-column layout; mobile users reach *Conceptos* from *Resumen*, `SupplierForm`, or the *Tu cuenta* sheet).
- **`memory.md`**: this slice fixes no review findings.

## Decisions & Deviations

Deviations from existing design/specs: extends `system-design.md` post-MVP. `system-design.md` (*Screens → Resumen* and "These are the only searches and filters in the MVP") previously restricted *Resumen* to searching `name`/`legal_name` and sorting by `overdue | name | total` without extra filters. Per confirmed user decisions, this slice adds a *concepto* filter, *concepto* search matching, and *concepto* sorting to *Resumen*, and updates `system-design.md` accordingly.

Confirmed product and technical decisions:

1. **One optional *concepto* per supplier (`suppliers.concept_id` nullable).** A new `concepts` table holds user-defined concepts, and `suppliers.concept_id` is a nullable UUID foreign key (`ON DELETE SET NULL ON UPDATE CASCADE`). Existing suppliers, extraction-created suppliers, and manually created suppliers without a selection have `concept_id = null`.
2. **Deleting a *concepto* clears it from assigned suppliers.** Deleting a concept (`DELETE /api/concepts/:id`) deletes the row in a transaction (after `AuditService.snapshot`), and Postgres `ON DELETE SET NULL` atomically sets `suppliers.concept_id = NULL` on any supplier that referenced it. The UI confirmation states how many suppliers will be cleared.
3. **Trimmed, case-insensitive unique names.** Concept names are trimmed and required (`name_required`). Postgres enforces `CHECK ("name" = btrim("name") AND "name" <> '')` and `CREATE UNIQUE INDEX "concepts_name_lower_key" ON "concepts" (lower("name"))` so duplicates differing only by case or whitespace return `409` (`concept_taken`).
4. **Concurrency & FK integrity (C1).** `SuppliersService.create`/`update` validates a non-null `conceptId` UUID before writing (`concept_not_found` `400` if invalid) and catches Postgres FK violation (`23503` on `suppliers_concept_id_fkey`) if a concurrent `DELETE /api/concepts/:id` commits first, returning `409` (`concept_not_found`) instead of a 500.
5. **Backwards-compatible `SupplierInput` parsing.** `parseSupplierInput` uses `bodyWithOptionalKeys(body, ['name', 'legalName', 'cuit', 'paymentTermDays', 'notes'], ['conceptId'])` with omitted `conceptId` defaulting to `null` (preserving full-replacement semantics on `PUT /api/suppliers/:id` without breaking existing backend test payloads), while `frontend/src/accounts-api.ts` always sends `conceptId: string | null`.
6. **Audit trail (`AuditService`).** Add `'concepts'` to `AuditEntity` so `create`, `update`, and `delete` on `concepts` record `audit_log` entries in the same transaction; `suppliers` `create`/`update` already snapshot and audit the full supplier row including `concept_id`.
7. **Dual UI management & *Resumen* integration.**
   - **Dedicated `/conceptos` screen (`Conceptos.tsx`)**: linked from the desktop sidebar (`Shell.tsx`), *Resumen* header, `SupplierForm`, and mobile *Tu cuenta* sheet (`Shell.tsx`). Supports creating, inline renaming, and inline delete confirmation (showing `supplierCount`).
   - **Inline in `SupplierForm.tsx`**: `Concepto` `<select>` (`Sin concepto` + all concepts) plus an inline `+ Nuevo concepto` form that calls `POST /api/concepts`, appends the new concept to the list, and selects it without losing unsaved supplier inputs.
   - **Display & *Resumen* controls**: `Proveedor.tsx` shows the supplier's concept (or `Sin concepto` with an edit link). `Resumen.tsx` renders a concept badge in `.resumen-name-wrap`, adds a `Concepto` filter dropdown (`Todos los conceptos`, `Sin concepto`, and each concept, persisted in `?concepto=` and `resumen-search.ts`), adds `Concepto` to `Ordenar` (`sort=concept`), and matches `concept.name` in `q` search; `SummaryCard` totals reflect the filtered suppliers from the same backend `RepeatableRead` snapshot (`D1`).

## Interface

### Database (`backend/prisma/schema.prisma` + new migration)

- `Concept` (`@@map("concepts")`):
  - `id String @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid`
  - `name String`
  - `createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz(6)`
  - `updatedAt DateTime @default(now()) @updatedAt @map("updated_at") @db.Timestamptz(6)`
  - `suppliers Supplier[]`
- `Supplier` additions:
  - `conceptId String? @map("concept_id") @db.Uuid`
  - `concept Concept? @relation(fields: [conceptId], references: [id], onDelete: SetNull, onUpdate: Cascade)`
  - `@@index([conceptId])`
- Hand-written SQL constraints in migration:
  - `ALTER TABLE "concepts" ADD CONSTRAINT "concepts_name_non_empty" CHECK ("name" = btrim("name") AND "name" <> '');`
  - `CREATE UNIQUE INDEX "concepts_name_lower_key" ON "concepts" (lower("name"));`

### Backend API & Services

- **New `ConceptsModule` (`backend/src/concepts/`)** behind global `SessionGuard`:
  - `GET /api/concepts`: returns `{ concepts: { id: string; name: string; supplierCount: number }[] }`, sorted by Spanish collator (`sensitivity: 'base'`) then `id`.
  - `POST /api/concepts`: body `{ name: string }` -> `201 { id: string; name: string }` (`400 name_required`, `409 concept_taken`).
  - `PUT /api/concepts/:id`: body `{ name: string }` -> `204` (`400 name_required`, `404` on non-UUID/missing id, `409 concept_taken`).
  - `DELETE /api/concepts/:id` -> `204` (`404` on non-UUID/missing id; clears `suppliers.concept_id` via `ON DELETE SET NULL`).
- **Audit & Errors**:
  - `AuditEntity` (`backend/src/audit/audit.service.ts`): add `'concepts'`.
  - `FieldErrorCode` (`backend/src/common/field-errors.ts`): add `'concept_taken' | 'concept_not_found'`.
- **Suppliers & Balances (`backend/src/suppliers/`, `backend/src/balances/`)**:
  - `SupplierFields` (`supplier-input.ts`): add `conceptId: string | null`. Non-null `conceptId` must be a string and valid UUID (`concept_not_found` `400` if invalid UUID, `409` if FK missing).
  - `SupplierSort` (`balances.types.ts`): `'overdue' | 'name' | 'total' | 'concept'` (`concept` sorts by `concept.name` via Spanish collator, `null` last, tie-broken by `byName`).
  - `SupplierListRow` & `SupplierAccount`: add `concept: { id: string; name: string } | null`.
  - `GET /api/suppliers` query (`parseListQuery` in `suppliers.controller.ts`): add optional `conceptId` (`''` = all, `'none'` = `concept_id IS NULL`, UUID = `concept_id = conceptId`; any other value or array throws `400 invalidRequest()`).
  - `BalancesService.listSuppliers`: `q` matches `name`, `legal_name`, and `concept_name` via `fold()`; `conceptId` filters rows before `totals` aggregation so `totals` always match the filtered suppliers in the same snapshot.

### Frontend (`frontend/src/`)

- `accounts-api.ts`:
  - Add `ConceptRef` (`{ id: string; name: string }`), `ConceptRow` (`ConceptRef & { supplierCount: number }`), `ConceptList`, `ConceptInput`, and `listConcepts`, `createConcept`, `updateConcept`, `deleteConcept`.
  - Add `'concept'` to `SupplierSort`, `'concept_taken' | 'concept_not_found'` to `FieldErrorCode`, `concept: ConceptRef | null` to `SupplierListRow` and `SupplierAccount`, `conceptId: string | null` to `SupplierInput`, and `conceptId?: string` to `listSuppliers` (`conceptId` query param omitted when empty).
- `labels.ts`: add `SUPPLIER_SORT_LABELS.concept = 'Concepto'` and Spanish messages for `concept_taken` (`'Ya existe un concepto con ese nombre.'`) and `concept_not_found` (`'Ese concepto no existe o fue eliminado.'`).
- `Shell.tsx` & `Icons.tsx`: add `/conceptos` route, `IconTag`, sidebar `Conceptos` link, and `Conceptos` link inside the mobile *Tu cuenta* sheet.
- `screens/Conceptos.tsx`: create form, concept list with `supplierCount`, inline rename form, and inline delete confirmation.
- `screens/SupplierForm.tsx`: `Concepto` `<select>`, inline `+ Nuevo concepto` creation panel, and link to `/conceptos`.
- `screens/Proveedor.tsx`: display supplier's concept in `.supplier-header` (or `Sin concepto` + link to edit).
- `screens/Resumen.tsx`: concept badge in `.resumen-name-wrap`, `Concepto` filter `<select>` synced with `?concepto=`, `Concepto` sort option, updated search placeholder/empty copy, and `/conceptos` link in header.

## Behaviors to test

Through the public interfaces (`GET/POST/PUT/DELETE /api/concepts`, `GET/POST/PUT /api/suppliers`, `GET /api/suppliers/:id`, DB table constraints, `accounts-api`, `Conceptos`, `SupplierForm`, `Proveedor`, `Resumen`):

1. **DB constraints & FK cascade**:
   - Rejects blank, whitespace-only, or untrimmed concept names (`concepts_name_non_empty`) and case-insensitive duplicates (`concepts_name_lower_key`).
   - Deleting a concept from `concepts` sets `suppliers.concept_id` to `NULL` without deleting the supplier.
2. **Concepts CRUD & audit (`concepts.spec.ts`, `audit-rollback.spec.ts`, `routes.spec.ts`)**:
   - Lists concepts sorted case-insensitively with Spanish collation and accurate `supplierCount`.
   - Creates, trims, and audits a concept (`201`); rejects blank (`400 name_required`) and case-insensitive duplicate (`409 concept_taken`).
   - Renames and audits a concept (`204`); rejects blank, duplicate (`409`), and unknown/non-UUID id (`404`).
   - Deletes a concept (`204`), clears `concept_id` on assigned suppliers, records `audit_log` delete entry (`before` snapshot, `after: null`), and returns `404` on unknown/non-UUID id.
   - Rolls back concept write when `AuditService` fails (`audit-rollback.spec.ts`); `routes.spec.ts` verifies `401` without session on all `/api/concepts` routes.
3. **Supplier concept assignment & concurrency (`suppliers.spec.ts`)**:
   - `POST /api/suppliers` and `PUT /api/suppliers/:id` assign, change, and clear (`null`) `conceptId`; omitted `conceptId` defaults to `null`.
   - Rejects invalid UUID or non-existent `conceptId` with `concept_not_found`, including under a concurrent `DELETE /api/concepts/:id` race (`23503` FK violation mapped cleanly instead of 500).
4. **Balances, search, filter, sort (`balances.spec.ts`)**:
   - `GET /api/suppliers` and `GET /api/suppliers/:id` return `concept: { id, name } | null`.
   - `?conceptId=<uuid>` filters suppliers and updates `totals` (`notDue`, `overdue`, `credit`, `balance`) to match only those suppliers; `?conceptId=none` returns only suppliers without a concept; malformed `?conceptId=` returns `400`.
   - `?q=<concept>` matches accent- and case-insensitively on `concept.name`.
   - `?sort=concept` orders by concept name (Spanish collator), places `null` concepts last, and breaks ties by supplier name.
5. **Frontend (`accounts-api.spec.ts`, `Conceptos.spec.tsx`, `SupplierForm.spec.tsx`, `Proveedor.spec.tsx`, `Resumen.spec.tsx`)**:
   - API client sends expected URLs, methods, query params, and bodies.
   - `Conceptos`: create, blank/duplicate error display, inline rename, inline delete confirmation showing supplier count.
   - `SupplierForm`: loads concepts, preselects existing concept on edit, clears to `null`, and inline `+ Nuevo concepto` creates, adds, and selects the new concept without losing form state.
   - `Proveedor`: renders assigned concept and `Sin concepto` fallback.
   - `Resumen`: renders concept badge, filters by concept or `Sin concepto` via `?concepto=`, sorts by `Concepto`, and shows empty-filter message when no suppliers match.

## Steps

1. **Schema & migration**: Add `Concept` and `Supplier.conceptId` to `backend/prisma/schema.prisma`, create and apply a hand-edited migration (`concepts_name_non_empty`, `concepts_name_lower_key`, `ON DELETE SET NULL`), run `npx prisma generate`, and add DB constraint/cascade tests.
2. **Backend `ConceptsModule` & `AuditService`**: Add `'concepts'` to `AuditEntity`, `'concept_taken' | 'concept_not_found'` to `field-errors.ts`, implement `ConceptsModule` (`concept-input.ts`, `concepts.service.ts`, `concepts.controller.ts`) and register it in `AppModule`, update `routes.spec.ts` and `audit-rollback.spec.ts`, and add `concepts.spec.ts`.
3. **Backend `SuppliersModule` & `BalancesModule`**: Update `supplier-input.ts` and `suppliers.service.ts` to validate/persist `conceptId` and map `23503` FK violations to `concept_not_found`; update `balances.types.ts`, `balances.service.ts`, and `suppliers.controller.ts` for `concept` projection, `q` concept matching, `conceptId` filtering (`uuid | 'none'`), and `sort = 'concept'`; expand `suppliers.spec.ts` and `balances.spec.ts`.
4. **Frontend API, labels, shell & *Conceptos* screen**: Update `accounts-api.ts`, `labels.ts`, `Icons.tsx`, `Shell.tsx`, `screen-test.tsx`, and existing test fixtures (`accounts-api.spec.ts`, `Proveedor.spec.tsx`, `AplicarCredito.spec.tsx`); implement `Conceptos.tsx` + `Conceptos.spec.tsx`.
5. **Frontend `SupplierForm`, `Proveedor` & `Resumen`**: Update `SupplierForm.tsx` (concept `<select>` + inline `+ Nuevo concepto`), `Proveedor.tsx` (header concept display), `Resumen.tsx` (badge, `?concepto=` filter, `Concepto` sort, `/conceptos` link), and `index.css`; add/update `SupplierForm.spec.tsx`, `Proveedor.spec.tsx`, and `Resumen.spec.tsx`.
6. **Docs & verification**: Update `system-design.md` (`Data model` and `Screens`) to document `concepts` and *Resumen* concept filtering/sorting/search; run backend and frontend `lint` (including `check:cuits`), `typecheck`, and `test`.

## Doors

- **`one-way (execution-time)`**: **None** during implementation or tests (tests run only against the local test Postgres with `test/no-network.ts` active and no external APIs or real data touched).
- **`one-way (merge-time)`**:
  - **Database migration (`concepts` table & `suppliers.concept_id`)**: Adds a new `concepts` table and nullable `suppliers.concept_id` column (`ON DELETE SET NULL`). Existing supplier rows stay intact with `concept_id = NULL` (no backfill or transformation), **but** once production users create concepts and assign them to suppliers, rolling back the migration drops `suppliers.concept_id` and `concepts` and loses those assignments. Blast radius is minimized by keeping `concept_id` nullable (`ON DELETE SET NULL`), enforcing `concepts_name_non_empty` and `concepts_name_lower_key` in Postgres, and leaving all financial tables/balances untouched. Human should inspect the migration SQL before merging.
  - **Hard delete of concepts (`DELETE /api/concepts/:id`)**: Deleting a concept removes the `concepts` row and clears `suppliers.concept_id` to `NULL` via `ON DELETE SET NULL`; reverting code cannot restore lost assignments (though `audit_log` preserves the deleted concept's `before` JSON snapshot). Blast radius is minimized by showing the exact affected supplier count in an inline confirmation prompt before deleting, recording `audit_log` in the transaction, and keeping all financial documents, payments, and balances unaffected.
- **`two-way`**:
  - `ConceptsModule`, `SuppliersService` `conceptId` handling, `BalancesService` `concept` projection/search/filter/sort, `accounts-api.ts`, `labels.ts`, `Shell.tsx`, `Conceptos.tsx`, `SupplierForm.tsx`, `Proveedor.tsx`, `Resumen.tsx`, CSS updates, and `system-design.md` updates.
