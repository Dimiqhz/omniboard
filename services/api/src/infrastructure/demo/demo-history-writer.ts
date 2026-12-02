import type { PrismaClient } from '../prisma/generated/client.js';
import type { DemoHistory } from './demo-history.js';

/** Organization and project that hold the demo history; a rerun replaces only the project. */
export const DEMO_ORGANIZATION = { slug: 'demo-flow-history', name: 'Демо: поток задач' } as const;
export const DEMO_PROJECT = { key: 'FLOW', name: 'Платформа' } as const;
const DEMO_BOARD_NAME = 'Разработка';
const DEMO_SEAT_COUNT = 50;
const WRITE_TIMEOUT_MS = 60_000;

export interface DemoWriteOptions {
  /** An existing user to make the owner of the demo organization, so the data can be viewed. */
  readonly ownerEmail?: string;
}

export interface DemoWriteResult {
  readonly organizationId: string;
  readonly projectId: string;
  readonly boardId: string;
  readonly cards: number;
  readonly events: number;
}

/** The requested owner is not an existing user; nothing has been written. */
export class DemoOwnerNotFoundError extends Error {
  constructor() {
    super('DEMO_HISTORY_OWNER_EMAIL names no existing user.');
    this.name = 'DemoOwnerNotFoundError';
  }
}

type Tx = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

async function removeDemoProject(tx: Tx, organizationId: string): Promise<void> {
  const project = await tx.project.findUnique({
    where: { organizationId_key: { organizationId, key: DEMO_PROJECT.key } },
    select: { id: true },
  });
  if (project === null) return;
  await tx.cardEvent.deleteMany({ where: { card: { board: { projectId: project.id } } } });
  await tx.card.deleteMany({ where: { board: { projectId: project.id } } });
  await tx.column.deleteMany({ where: { board: { projectId: project.id } } });
  await tx.board.deleteMany({ where: { projectId: project.id } });
  await tx.project.delete({ where: { id: project.id } });
}

/**
 * Creates or finds the history's users by email and returns the database id of each generated
 * actor.
 */
async function upsertActors(
  tx: Tx,
  organizationId: string,
  history: DemoHistory,
): Promise<ReadonlyMap<string, string>> {
  const databaseIds = new Map<string, string>();
  for (const actor of history.actors) {
    const user = await tx.user.upsert({
      where: { email: actor.email },
      update: { displayName: actor.displayName },
      create: { id: actor.id, email: actor.email, displayName: actor.displayName },
      select: { id: true },
    });
    databaseIds.set(actor.id, user.id);
    await tx.membership.upsert({
      where: { organizationId_userId: { organizationId, userId: user.id } },
      update: {},
      create: { organizationId, userId: user.id, role: 'member' },
    });
  }
  return databaseIds;
}

async function addOwner(tx: Tx, organizationId: string, email: string | undefined): Promise<void> {
  if (email === undefined) return;
  const user = await tx.user.findUnique({ where: { email }, select: { id: true } });
  if (user === null) throw new DemoOwnerNotFoundError();
  await tx.membership.upsert({
    where: { organizationId_userId: { organizationId, userId: user.id } },
    update: { role: 'owner' },
    create: { organizationId, userId: user.id, role: 'owner' },
  });
}

/**
 * Replaces the demo project with `history` in one transaction, so a failure keeps the previous one.
 * The organization row is locked first, which serialises concurrent runs.
 */
export async function writeDemoHistory(
  client: PrismaClient,
  history: DemoHistory,
  options: DemoWriteOptions = {},
): Promise<DemoWriteResult> {
  return client.$transaction(
    async (tx) => {
      const organization = await tx.organization.upsert({
        where: { slug: DEMO_ORGANIZATION.slug },
        update: {},
        create: {
          name: DEMO_ORGANIZATION.name,
          slug: DEMO_ORGANIZATION.slug,
          plan: 'business',
          seatCount: DEMO_SEAT_COUNT,
        },
        select: { id: true },
      });
      await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${organization.id}::uuid FOR UPDATE`;
      await removeDemoProject(tx, organization.id);
      const userIds = await upsertActors(tx, organization.id, history);
      await addOwner(tx, organization.id, options.ownerEmail);

      const startedAt = history.cards[0]?.createdAt ?? new Date();
      const project = await tx.project.create({
        data: {
          organizationId: organization.id,
          key: DEMO_PROJECT.key,
          name: DEMO_PROJECT.name,
          boards: { create: { name: DEMO_BOARD_NAME, createdAt: startedAt, updatedAt: startedAt } },
        },
        select: { id: true, boards: { select: { id: true } } },
      });
      const boardId = project.boards[0]?.id ?? '';
      await tx.column.createMany({
        data: history.columns.map((column) => ({ ...column, boardId })),
      });
      const cardsInCreationOrder = [...history.cards].sort(
        (first, second) => first.createdAt.getTime() - second.createdAt.getTime(),
      );
      await tx.card.createMany({
        data: cardsInCreationOrder.map((card) => ({
          id: card.id,
          boardId,
          columnId: card.columnId,
          title: card.title,
          description: card.description,
          rank: card.rank,
          version: card.version,
          createdAt: card.createdAt,
          updatedAt: card.updatedAt,
          archivedAt: card.archivedAt,
          assigneeId: card.assigneeId === null ? null : (userIds.get(card.assigneeId) ?? null),
        })),
      });
      await tx.cardEvent.createMany({
        data: history.events.map((event) => ({
          id: event.id,
          cardId: event.cardId,
          boardId,
          type: event.type,
          fromColumnId: event.fromColumnId,
          toColumnId: event.toColumnId,
          actorId: userIds.get(event.actorId) ?? null,
          changedFields: [...event.changedFields],
          occurredAt: event.occurredAt,
        })),
      });
      return {
        organizationId: organization.id,
        projectId: project.id,
        boardId,
        cards: history.cards.length,
        events: history.events.length,
      };
    },
    { timeout: WRITE_TIMEOUT_MS, maxWait: WRITE_TIMEOUT_MS },
  );
}
