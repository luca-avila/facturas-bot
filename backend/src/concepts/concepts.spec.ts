import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import {
  createTestApp,
  createUser,
  signIn,
  type CreatedTestUser,
} from '../../test/app.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('concepts', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let ana: CreatedTestUser;
  let session: string;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    ana = await createUser(app, { name: 'Ana' });
    session = await signIn(app, ana);
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const get = () => http().get('/api/concepts').set('Cookie', `session=${session}`);
  const post = (body: unknown) =>
    http()
      .post('/api/concepts')
      .set('Cookie', `session=${session}`)
      .send(body as object);
  const put = (id: string, body: unknown) =>
    http()
      .put(`/api/concepts/${id}`)
      .set('Cookie', `session=${session}`)
      .send(body as object);
  const del = (id: string) =>
    http().delete(`/api/concepts/${id}`).set('Cookie', `session=${session}`);

  const auditFor = (id: string) =>
    prisma.$queryRaw<
      {
        action: string;
        user_id: string;
        before: { name?: string } | null;
        after: { name?: string } | null;
      }[]
    >`
      SELECT action, user_id::text, before, after
      FROM audit_log
      WHERE entity = 'concepts' AND entity_id = ${id}::uuid
      ORDER BY created_at`;

  async function create(name: string): Promise<{ id: string; name: string }> {
    const res = await post({ name }).expect(201);
    return res.body as { id: string; name: string };
  }

  describe('create', () => {
    it('creates and trims a concept and records an audit entry', async () => {
      const name = `Verdulería ${randomUUID()}`;
      const res = await post({ name: `  ${name}  ` }).expect(201);
      expect(res.body).toEqual({
        id: expect.any(String) as unknown,
        name,
      });

      const { id } = res.body as { id: string };
      const row = await prisma.concept.findUniqueOrThrow({ where: { id } });
      expect(row.name).toBe(name);

      expect(await auditFor(id)).toEqual([
        {
          action: 'create',
          user_id: ana.id,
          before: null,
          after: expect.objectContaining({ id, name }) as unknown,
        },
      ]);
    });

    it('refuses an empty or whitespace-only name with name_required', async () => {
      for (const name of ['', '   ']) {
        const res = await post({ name }).expect(400);
        expect(res.body).toEqual({
          errors: [{ field: 'name', code: 'name_required' }],
        });
      }
    });

    it('refuses malformed bodies', async () => {
      for (const body of [{}, { name: 123 }, { name: 'A', extra: 1 }]) {
        await post(body).expect(400);
      }
    });

    it('refuses a case-insensitive or whitespace duplicate with 409 concept_taken', async () => {
      const token = randomUUID();
      await create(`Bebidas ${token}`);

      const res = await post({ name: `  BEBIDAS ${token} ` }).expect(409);
      expect(res.body).toEqual({
        errors: [{ field: 'name', code: 'concept_taken' }],
      });
    });
  });

  describe('list', () => {
    it('sorts case-insensitively with Spanish collation and includes supplierCount', async () => {
      const token = randomUUID();
      const nandu = await create(`Ñoquis ${token}`);
      const aceite = await create(`Ácido ${token}`);
      const bebidas = await create(`bebidas ${token}`);
      const carnes = await create(`Carnes ${token}`);

      await prisma.supplier.create({
        data: { name: `S1 ${token}`, conceptId: bebidas.id },
      });
      await prisma.supplier.create({
        data: { name: `S2 ${token}`, conceptId: bebidas.id },
      });

      const res = await get().expect(200);
      const concepts = (
        res.body as {
          concepts: { id: string; name: string; supplierCount: number }[];
        }
      ).concepts.filter((c) => c.name.endsWith(token));

      expect(concepts).toEqual([
        { id: aceite.id, name: `Ácido ${token}`, supplierCount: 0 },
        { id: bebidas.id, name: `bebidas ${token}`, supplierCount: 2 },
        { id: carnes.id, name: `Carnes ${token}`, supplierCount: 0 },
        { id: nandu.id, name: `Ñoquis ${token}`, supplierCount: 0 },
      ]);
    });
  });

  describe('update', () => {
    it('renames a concept, trims it, and records an audit entry', async () => {
      const token = randomUUID();
      const original = `Original ${token}`;
      const renamed = `Renombrado ${token}`;
      const { id } = await create(original);

      await put(id, { name: `  ${renamed} ` }).expect(204);

      const row = await prisma.concept.findUniqueOrThrow({ where: { id } });
      expect(row.name).toBe(renamed);

      const entries = await auditFor(id);
      expect(entries).toHaveLength(2);
      expect(entries[1]).toEqual({
        action: 'update',
        user_id: ana.id,
        before: expect.objectContaining({ id, name: original }) as unknown,
        after: expect.objectContaining({ id, name: renamed }) as unknown,
      });
    });

    it('allows changing the casing of its own name', async () => {
      const token = randomUUID();
      const { id } = await create(`lacteos ${token}`);

      await put(id, { name: `Lácteos ${token}` }).expect(204);
      const row = await prisma.concept.findUniqueOrThrow({ where: { id } });
      expect(row.name).toBe(`Lácteos ${token}`);
    });

    it('refuses blank names and duplicates on rename', async () => {
      const token = randomUUID();
      const { id } = await create(`Alpha ${token}`);
      await create(`Beta ${token}`);

      const blankRes = await put(id, { name: '   ' }).expect(400);
      expect(blankRes.body).toEqual({
        errors: [{ field: 'name', code: 'name_required' }],
      });

      const dupRes = await put(id, { name: `BETA ${token}` }).expect(409);
      expect(dupRes.body).toEqual({
        errors: [{ field: 'name', code: 'concept_taken' }],
      });
    });

    it('returns 404 on unknown or non-UUID id', async () => {
      await put(randomUUID(), { name: `X ${randomUUID()}` }).expect(404);
      await put('not-a-uuid', { name: `X ${randomUUID()}` }).expect(404);
    });
  });

  describe('delete', () => {
    it('deletes the concept, clears suppliers.concept_id, and audits the deletion', async () => {
      const token = randomUUID();
      const name = `Descartable ${token}`;
      const { id } = await create(name);

      const supplier = await prisma.supplier.create({
        data: { name: `Proveedor ${token}`, conceptId: id },
      });

      await del(id).expect(204);

      expect(await prisma.concept.findUnique({ where: { id } })).toBeNull();
      const refreshedSupplier = await prisma.supplier.findUniqueOrThrow({
        where: { id: supplier.id },
      });
      expect(refreshedSupplier.conceptId).toBeNull();

      const entries = await auditFor(id);
      expect(entries).toHaveLength(2);
      expect(entries[1]).toEqual({
        action: 'delete',
        user_id: ana.id,
        before: expect.objectContaining({ id, name }) as unknown,
        after: null,
      });
    });

    it('returns 404 on unknown or non-UUID id', async () => {
      await del(randomUUID()).expect(404);
      await del('not-a-uuid').expect(404);
    });
  });
});
