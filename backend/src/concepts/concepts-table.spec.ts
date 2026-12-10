import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';

describe('concepts table', () => {
  const prisma = new PrismaService();

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function insertConcept(name: string): Promise<string> {
    const rows = await prisma.$queryRaw<{ id: string }[]>`
      INSERT INTO concepts (name)
      VALUES (${name})
      RETURNING id`;
    return rows[0].id;
  }

  it('accepts a trimmed non-empty concept name', async () => {
    const name = `Verdulería ${randomUUID()}`;
    await expect(insertConcept(name)).resolves.toBeDefined();
  });

  it.each([
    ['empty string', ''],
    ['whitespace only', '   '],
    ['leading space', ` Bebidas ${randomUUID()}`],
    ['trailing space', `Bebidas ${randomUUID()} `],
  ])('refuses %s via concepts_name_non_empty', async (_, name) => {
    await expect(insertConcept(name)).rejects.toThrow(
      /concepts_name_non_empty/,
    );
  });

  it('refuses case-insensitive duplicate names via concepts_name_lower_key', async () => {
    const token = randomUUID();
    await insertConcept(`Carnicería ${token}`);
    await expect(insertConcept(`carnicería ${token}`)).rejects.toThrow(
      /concepts_name_lower_key/,
    );
  });

  it('sets suppliers.concept_id to NULL when a concept is deleted without deleting the supplier', async () => {
    const conceptId = await insertConcept(`Lácteos ${randomUUID()}`);
    const supplier = await prisma.supplier.create({
      data: {
        name: `Tambo ${randomUUID()}`,
        conceptId,
      },
    });

    await prisma.$executeRaw`DELETE FROM concepts WHERE id = ${conceptId}::uuid`;

    const refreshed = await prisma.supplier.findUniqueOrThrow({
      where: { id: supplier.id },
    });
    expect(refreshed.conceptId).toBeNull();
  });
});
