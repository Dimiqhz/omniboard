import { Inject, Injectable } from '@nestjs/common';
import type {
  CardFlowSource,
  FlowData,
  FlowDataRequest,
} from '../../application/analytics/card-flow-source.port.js';
import type { FlowCard, FlowColumn, FlowEvent } from '../../domain/analytics/flow-types.js';
import type { PrismaClient } from './generated/client.js';
import { PRISMA_CLIENT } from './prisma-client.provider.js';

interface FlowEventRow {
  readonly id: string;
  readonly cardId: string;
  readonly type: string;
  readonly fromColumnId: string | null;
  readonly toColumnId: string | null;
  readonly occurredAt: Date;
}

function isColumnEvent(type: string): type is FlowEvent['type'] {
  return type === 'created' || type === 'moved';
}

function toFlowEvent(row: FlowEventRow): FlowEvent[] {
  if (!isColumnEvent(row.type)) return [];
  return [{ ...row, type: row.type }];
}

/**
 * Project flow built from `card_events` and the current `columns` and `cards`, with no table of its
 * own. A card's assignee is `cards.assignee_id` and may be absent.
 */
@Injectable()
export class PrismaCardFlowSource implements CardFlowSource {
  constructor(@Inject(PRISMA_CLIENT) private readonly client: PrismaClient) {}

  async findProjectColumns(
    organizationId: string,
    projectId: string,
  ): Promise<readonly FlowColumn[] | null> {
    const project = await this.client.project.findFirst({
      where: { id: projectId, organizationId },
      select: {
        boards: {
          where: { archivedAt: null },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            columns: {
              where: { archivedAt: null },
              orderBy: { rank: 'asc' },
              select: { id: true, name: true, rank: true, wipLimit: true },
            },
          },
        },
      },
    });
    if (project === null) return null;
    return project.boards.flatMap((board) =>
      board.columns.map((column) => ({ ...column, boardId: board.id })),
    );
  }

  async findFlowData(request: FlowDataRequest): Promise<FlowData> {
    if (request.boardIds.length === 0) return { cards: [], events: [] };
    const [cards, events] = await Promise.all([this.readCards(request), this.readEvents(request)]);
    return { cards, events };
  }

  async findTeamMemberIds(organizationId: string, roleId: string): Promise<readonly string[]> {
    const members = await this.client.membership.findMany({
      where: { organizationId, customRoleId: roleId },
      select: { userId: true },
    });
    return members.map((member) => member.userId);
  }

  async findDisplayNames(
    organizationId: string,
    userIds: readonly string[],
  ): Promise<ReadonlyMap<string, string>> {
    const users = await this.client.user.findMany({
      where: { id: { in: [...userIds] }, memberships: { some: { organizationId } } },
      select: { id: true, displayName: true },
    });
    return new Map(users.map((user) => [user.id, user.displayName]));
  }

  private async readCards(request: FlowDataRequest): Promise<FlowCard[]> {
    return this.client.card.findMany({
      where: {
        boardId: { in: [...request.boardIds] },
        createdAt: { lt: request.endsAt },
        OR: [{ archivedAt: null }, { archivedAt: { gte: request.startsAt } }],
      },
      select: {
        id: true,
        boardId: true,
        columnId: true,
        createdAt: true,
        archivedAt: true,
        assigneeId: true,
      },
      take: request.maxEvents + 1,
    });
  }

  private async readEvents(request: FlowDataRequest): Promise<FlowEvent[]> {
    const boardIds = [...request.boardIds];
    const firstColumnIds = [...request.firstColumnIds];
    const { startsAt, endsAt } = request;
    const rows = await this.client.$queryRaw<FlowEventRow[]>`
      WITH relevant AS (
        SELECT id FROM cards
        WHERE board_id = ANY(${boardIds}::uuid[])
          AND created_at < ${endsAt}::timestamptz
          AND (archived_at IS NULL OR archived_at >= ${startsAt}::timestamptz)
      )
      SELECT e.id, e.card_id AS "cardId", e.type::text AS type, e.from_column_id AS "fromColumnId",
             e.to_column_id AS "toColumnId", e.occurred_at AS "occurredAt"
      FROM card_events e
      WHERE e.board_id = ANY(${boardIds}::uuid[])
        AND e.occurred_at >= ${startsAt}::timestamptz AND e.occurred_at < ${endsAt}::timestamptz
        AND e.type IN ('created', 'moved')
      UNION
      SELECT l.id, l."cardId", l.type, l."fromColumnId", l."toColumnId", l."occurredAt"
      FROM relevant r CROSS JOIN LATERAL (
        SELECT e.id, e.card_id AS "cardId", e.type::text AS type, e.from_column_id AS "fromColumnId",
               e.to_column_id AS "toColumnId", e.occurred_at AS "occurredAt"
        FROM card_events e
        WHERE e.card_id = r.id AND e.occurred_at < ${startsAt}::timestamptz
          AND e.type IN ('created', 'moved')
        ORDER BY e.occurred_at DESC, e.id DESC LIMIT 1
      ) l
      UNION
      SELECT l.id, l."cardId", l.type, l."fromColumnId", l."toColumnId", l."occurredAt"
      FROM relevant r CROSS JOIN LATERAL (
        SELECT e.id, e.card_id AS "cardId", e.type::text AS type, e.from_column_id AS "fromColumnId",
               e.to_column_id AS "toColumnId", e.occurred_at AS "occurredAt"
        FROM card_events e
        WHERE e.card_id = r.id AND e.occurred_at < ${startsAt}::timestamptz
          AND e.type = 'moved' AND e.from_column_id = ANY(${firstColumnIds}::uuid[])
        ORDER BY e.occurred_at, e.id LIMIT 1
      ) l
      UNION
      SELECT l.id, l."cardId", l.type, l."fromColumnId", l."toColumnId", l."occurredAt"
      FROM relevant r CROSS JOIN LATERAL (
        SELECT e.id, e.card_id AS "cardId", e.type::text AS type, e.from_column_id AS "fromColumnId",
               e.to_column_id AS "toColumnId", e.occurred_at AS "occurredAt"
        FROM card_events e
        WHERE e.card_id = r.id AND e.occurred_at < ${startsAt}::timestamptz AND e.type = 'created'
        ORDER BY e.occurred_at, e.id LIMIT 1
      ) l
      ORDER BY "occurredAt", id
      LIMIT ${request.maxEvents + 1}`;
    return rows.flatMap(toFlowEvent);
  }
}
