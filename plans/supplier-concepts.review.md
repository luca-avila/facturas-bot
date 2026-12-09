## What this change does
Before: Suppliers had no category or grouping; *Resumen* only searched by name or legal name and sorted by overdue, name, or total.
Now: Users can create, rename, and delete *conceptos* on `/conceptos` or inline in the supplier form, assign up to one optional *concepto* per supplier, view it on *Proveedor* and as a badge in *Resumen*, and search, filter (`?concepto=`), and sort by *concepto* in *Resumen* (with totals summing only the displayed rows).

## How it works
1. Postgres stores *conceptos* in a `concepts` table with a trimmed non-empty check (`concepts_name_non_empty`) and a case-insensitive unique index on `lower(name)` (`concepts_name_lower_key`, so duplicates differing only in case or whitespace fail at the DB level), linked via nullable `suppliers.concept_id` with `ON DELETE SET NULL`: `migration.sql` (backend/prisma/migrations/20261209212621_supplier_concepts/migration.sql), `schema.prisma` (backend/prisma/schema.prisma).
2. Authenticated `/api/concepts` endpoints list *conceptos* with `supplierCount` sorted by a Spanish base-sensitivity collator, or create, rename, and delete them inside transactions that lock the row via `AuditService.snapshot` (`SELECT ... FOR UPDATE`) and write `audit_log`; deleting a *concepto* lets Postgres clear `suppliers.concept_id` to `NULL`: `ConceptsController` (backend/src/concepts/concepts.controller.ts), `ConceptsService` (backend/src/concepts/concepts.service.ts).
3. Creating or updating a supplier validates an optional `conceptId` UUID, checks it exists inside the transaction, and maps Postgres foreign-key errors (`23503` on `suppliers_concept_id_fkey`) to `409 concept_not_found` if a concurrent delete commits first: `parseSupplierInput` (backend/src/suppliers/supplier-input.ts), `SuppliersService` (backend/src/suppliers/suppliers.service.ts).
4. Reading supplier lists or one supplier account joins `concepts` in one `RepeatableRead` snapshot, matches `concept.name` in `q` (accent- and case-folded), filters by `conceptId` (UUID or `none`) before summing `totals`, and supports `sort=concept` (Spanish collator, unassigned last): `parseListQuery` (backend/src/suppliers/suppliers.controller.ts), `BalancesService` (backend/src/balances/balances.service.ts).
5. The UI exposes `/conceptos` in the sidebar, *Resumen* header, `SupplierForm`, and mobile *Tu cuenta* sheet, shows affected supplier counts before inline delete, adds `+ Nuevo concepto` in `SupplierForm` without losing unsaved fields, and syncs *Resumen*'s *Concepto* filter and sort with URL params: `Conceptos` (frontend/src/screens/Conceptos.tsx), `SupplierForm` (frontend/src/screens/SupplierForm.tsx), `Resumen` (frontend/src/screens/Resumen.tsx), `Proveedor` (frontend/src/screens/Proveedor.tsx), `Shell` (frontend/src/Shell.tsx).

## Decisions the code made
- One nullable `concept_id` on `suppliers` instead of a join table: keeps the schema, badges, and sorting single-valued; multi-concept tagging later would require a migration.
- Optional `conceptId` in `parseSupplierInput` defaulting to `null` when omitted: keeps full-replacement `PUT` semantics and existing supplier API fixtures working, instead of requiring the key on every payload.
- Hard-deleting *conceptos* with `ON DELETE SET NULL` instead of soft-delete: avoids `deleted_at` filtering and name collisions on deleted rows, at the cost that deleted assignments cannot be restored.
- Filtering *Resumen* rows in JS inside `BalancesService.listSuppliers` over one `RepeatableRead` snapshot rather than dynamic SQL `WHERE`: keeps `totals`, rows, and error counts on one snapshot and reuses JS accent folding.
- Review fix (`SupplierForm.tsx`): guarded `handleCreateConcept` against duplicate in-flight requests from repeated `Enter` presses (recorded in `memory.md`).

## What the tests prove
- DB constraints reject empty, whitespace-only, and untrimmed names, reject case-insensitive duplicates, and clear `suppliers.concept_id` to `NULL` on delete without deleting the supplier.
- `/api/concepts` requires a session (`401` without cookie), trims and audits creates/renames/deletes, rolls back on `AuditService` failure, sorts with Spanish collation, counts suppliers, and rejects blanks (`400`), duplicates (`409`), and missing/non-UUID IDs (`404`).
- `POST/PUT /api/suppliers` assign, change, clear, and default `conceptId` to `null`, reject invalid UUIDs (`400`), and return `409 concept_not_found` on missing concepts including under a concurrent `DELETE` race.
- `GET /api/suppliers` and `GET /api/suppliers/:id` return `concept`, match `concept.name` in `q`, filter by `conceptId` or `none` while updating `totals`, and sort by `concept` with nulls last.
- Frontend tests cover navigation links, `Conceptos` CRUD and delete count confirmation, `SupplierForm` inline creation (and repeated `Enter` guard) and edit preselection/clearing, `Proveedor` badge/fallback, and `Resumen` badges, `?concepto=` URL sync, sort, and empty-filter state.
- Uncovered: concurrent `DELETE /api/concepts/:id` racing with `PUT /api/suppliers/:id` (only `POST` is raced in tests, though `PUT` shares `mapConstraintErrors`); singular `"1 proveedor"` text in `Conceptos` delete prompt.

## How to test manually
1. Open `/conceptos`, create `"Bebidas"` and `"Lácteos"`, try creating `"bebidas"` (expect duplicate error), rename one, and check supplier counts.
2. Open `/proveedores/nuevo`, enter a name, click `+ Nuevo concepto` to create `"Verdulería"` inline, verify it stays selected with unsaved fields intact, and save.
3. On *Resumen*, verify the concept badge, search `"verduleria"`, filter by `"Verdulería"` and `"Sin concepto"` (totals update), and sort by `Concepto`.
4. On `/conceptos`, click `Eliminar` on `"Verdulería"` (prompt warns about `1 proveedor`), confirm, and check *Proveedor* shows `Sin concepto · Asignar`.

## Merge danger
- Door: one-way, because once users assign *conceptos* in production, rolling back the migration drops `concepts`/`concept_id` and deleting a *concepto* hard-deletes the row and clears `suppliers.concept_id` without per-supplier undo.
- Blast radius: deleting a heavily used *concepto* clears it from every assigned supplier at once (documents, payments, and balances are unaffected); a faulty migration constraint would fail deployment.
- Look closely at:
  - `backend/prisma/migrations/20261209212621_supplier_concepts/migration.sql`: verify `CHECK` (`btrim`), `lower(name)` unique index, and `ON DELETE SET NULL`.
  - `ConceptsService.remove` (backend/src/concepts/concepts.service.ts): verify `audit.snapshot` precedes hard delete and no financial tables are touched.
  - `SuppliersService.create` / `update` (backend/src/suppliers/suppliers.service.ts): verify `23503` FK error mapping under concurrent concept delete.
- Open questions: None.
