import { Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { SessionUser } from '../auth/session.js';
import { conflict } from '../common/field-errors.js';
import { uniqueViolationIndex } from '../common/unique-violation.js';
import { isUuid } from '../common/uuid.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ConceptFields } from './concept-input.js';

const NAME_INDEX = 'concepts_name_lower_key';
const collator = new Intl.Collator('es', { sensitivity: 'base' });

export interface ConceptRow {
  id: string;
  name: string;
  supplierCount: number;
}

export interface ConceptList {
  concepts: ConceptRow[];
}

/** Manages supplier concepts (*conceptos*) with `audit_log` entries in the same transaction. */
@Injectable()
export class ConceptsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<ConceptList> {
    const rows = await this.prisma.concept.findMany({
      select: {
        id: true,
        name: true,
        _count: { select: { suppliers: true } },
      },
    });
    const concepts = rows
      .map((row) => ({
        id: row.id,
        name: row.name,
        supplierCount: row._count.suppliers,
      }))
      .sort(
        (a, b) =>
          collator.compare(a.name, b.name) ||
          (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
      );
    return { concepts };
  }

  async create(
    input: ConceptFields,
    user: SessionUser,
  ): Promise<{ id: string; name: string }> {
    return this.mapNameTaken(() =>
      this.prisma.$transaction(async (tx) => {
        const created = await tx.concept.create({
          data: { name: input.name },
          select: { id: true, name: true },
        });
        const after = await this.audit.snapshot(tx, 'concepts', created.id);
        await this.audit.record(tx, {
          userId: user.id,
          entity: 'concepts',
          entityId: created.id,
          action: 'create',
          before: null,
          after,
        });
        return created;
      }),
    );
  }

  async update(
    id: string,
    input: ConceptFields,
    user: SessionUser,
  ): Promise<void> {
    if (!isUuid(id)) throw new NotFoundException();
    await this.mapNameTaken(() =>
      this.prisma.$transaction(async (tx) => {
        const before = await this.audit.snapshot(tx, 'concepts', id);
        if (before === null) throw new NotFoundException();
        await tx.concept.update({
          where: { id },
          data: { name: input.name },
        });
        const after = await this.audit.snapshot(tx, 'concepts', id);
        await this.audit.record(tx, {
          userId: user.id,
          entity: 'concepts',
          entityId: id,
          action: 'update',
          before,
          after,
        });
      }),
    );
  }

  async remove(id: string, user: SessionUser): Promise<void> {
    if (!isUuid(id)) throw new NotFoundException();
    await this.prisma.$transaction(async (tx) => {
      const before = await this.audit.snapshot(tx, 'concepts', id);
      if (before === null) throw new NotFoundException();
      await tx.concept.delete({ where: { id } });
      await this.audit.record(tx, {
        userId: user.id,
        entity: 'concepts',
        entityId: id,
        action: 'delete',
        before,
        after: null,
      });
    });
  }

  private async mapNameTaken<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (uniqueViolationIndex(error) === NAME_INDEX) {
        throw conflict([{ field: 'name', code: 'concept_taken' }]);
      }
      throw error;
    }
  }
}
