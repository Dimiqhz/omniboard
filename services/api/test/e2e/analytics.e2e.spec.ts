import { randomUUID } from 'node:crypto';
import { ANALYTICS_MAX_RANGE_DAYS, flowReportSchema, type FlowReport } from '@omniboard/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_FLOW_EVENTS } from '../../src/application/analytics/card-flow-source.port.js';
import { buildFlowReport } from '../../src/domain/analytics/build-flow-report.js';
import { flowPeriod, isoDateOf } from '../../src/domain/analytics/flow-period.js';
import type { FlowCard, FlowColumn, FlowEvent } from '../../src/domain/analytics/flow-types.js';
import {
  DEMO_ORGANIZATION,
  DEMO_PROJECT,
  writeDemoHistory,
} from '../../src/infrastructure/demo/demo-history-writer.js';
import type { DemoHistory } from '../../src/infrastructure/demo/demo-history.js';
import { generateDemoHistory } from '../../src/infrastructure/demo/generate-demo-history.js';
import { errorCodeOf } from './support/error-code.js';
import { seedMember, seedRole } from './support/access-fixtures.js';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';
import { createBoard, createCard, createColumn } from './support/kanban-requests.js';
import {
  seedWorkspace,
  type TestMember,
  type TestWorkspace,
} from './support/workspace-fixtures.js';

const NOW = new Date('2026-12-01T15:30:00.000Z');
const DAY_MS = 86_400_000;
const HISTORY_DAYS = 90;
const SEED = 20_261_201;
const EVENTS_PER_INSERT = 5000;

const dayOffset = (days: number): string => isoDateOf(new Date(NOW.getTime() - days * DAY_MS));

interface ExpectedScope {
  readonly actorIds: ReadonlyMap<string, string>;
  readonly teamActorIds?: ReadonlySet<string>;
}

function expectedReport(
  history: DemoHistory,
  boardId: string,
  from: string,
  to: string,
  scope: ExpectedScope,
): FlowReport {
  const period = flowPeriod(from, to);
  const columns: FlowColumn[] = history.columns.map((column) => ({ ...column, boardId }));
  const cards: FlowCard[] = history.cards
    .filter((card) => card.createdAt < period.endsAt)
    .map((card) => ({
      id: card.id,
      boardId,
      columnId: card.columnId,
      createdAt: card.createdAt,
      archivedAt: card.archivedAt,
      assigneeId: scope.actorIds.get(card.assigneeId ?? '') ?? null,
    }))
    .filter(
      (card) =>
        scope.teamActorIds === undefined ||
        (card.assigneeId !== null && scope.teamActorIds.has(card.assigneeId)),
    );
  const events: FlowEvent[] = history.events.flatMap((event) =>
    event.type === 'updated' || event.occurredAt >= period.endsAt
      ? []
      : [{ ...event, type: event.type }],
  );
  const displayNames = new Map(
    history.actors.flatMap((actor) => {
      const id = scope.actorIds.get(actor.id);
      return id === undefined ? [] : [[id, actor.displayName] as const];
    }),
  );
  return buildFlowReport({ period, columns, cards, events, displayNames });
}

describe('Flow analytics (e2e)', () => {
  let api: ApiTestApp;
  const history = generateDemoHistory(SEED, NOW, HISTORY_DAYS);
  let reader: Awaited<ReturnType<typeof seedMember>>;
  let demo: { organizationId: string; projectId: string; boardId: string };
  let actorIds: ReadonlyMap<string, string>;

  function flowPath(
    who: { organizationId: string; projectId: string },
    query: Record<string, string> = {},
  ): string {
    const params = new URLSearchParams({
      projectId: who.projectId,
      from: dayOffset(HISTORY_DAYS - 1),
      to: dayOffset(0),
      ...query,
    });
    return `/organizations/${who.organizationId}/analytics/flow?${params.toString()}`;
  }

  beforeAll(async () => {
    api = await createApiTestApp();
    const email = `demo-owner-${randomUUID()}@example.com`;
    await api.prisma.user.create({ data: { email, displayName: 'Владелец демо' } });
    const written = await writeDemoHistory(api.prisma, history, { ownerEmail: email });
    demo = written;
    const users = await api.prisma.user.findMany({
      where: { email: { in: history.actors.map((actor) => actor.email) } },
      select: { id: true, email: true },
    });
    const idByEmail = new Map(users.map((user) => [user.email, user.id]));
    actorIds = new Map(
      history.actors.flatMap((actor) => {
        const id = idByEmail.get(actor.email);
        return id === undefined ? [] : [[actor.id, id] as const];
      }),
    );
    reader = await seedMember(api, demo, { role: 'admin' });
  });

  afterAll(async () => {
    await api.app.close();
  });

  describe('the report of the demo project', () => {
    it('is the report of the same history computed in memory, for the whole 90 days', async () => {
      const response = await reader.http.get(flowPath(demo));

      expect(response.status).toBe(200);
      const report = flowReportSchema.parse(response.body);
      const expected = expectedReport(
        history,
        demo.boardId,
        dayOffset(HISTORY_DAYS - 1),
        dayOffset(0),
        { actorIds },
      );
      expect(report.columns.map((column) => column.name)).toEqual([
        'Бэклог',
        'В работе',
        'Проверка',
        'Готово',
      ]);
      expect(report.cumulativeFlow.dates).toHaveLength(HISTORY_DAYS);
      expect(report).toEqual(expected);
    });

    it('is the same as in memory for a window in the middle of the history', async () => {
      const from = dayOffset(41);
      const to = dayOffset(28);

      const response = await reader.http.get(flowPath(demo, { from, to }));

      expect(response.status).toBe(200);
      const report = flowReportSchema.parse(response.body);
      const expected = expectedReport(history, demo.boardId, from, to, { actorIds });
      expect(report.throughput).toEqual(expected.throughput);
      expect(report.leadTime).toEqual(expected.leadTime);
      expect(report.cycleTime).toEqual(expected.cycleTime);
      expect(report.cumulativeFlow).toEqual(expected.cumulativeFlow);
      expect(report.wipByColumn).toEqual(expected.wipByColumn);
      expect(report.leadTime.count).toBeGreaterThan(0);
      expect(report.byAssignee).toEqual(expected.byAssignee);
    });

    it('names the members the cards are assigned to', async () => {
      const response = await reader.http.get(flowPath(demo));

      const report = flowReportSchema.parse(response.body);
      const named = report.byAssignee.filter((group) => group.userId !== null);
      const actorNames = history.actors.map((actor) => actor.displayName);
      expect(named.length).toBeGreaterThan(1);
      for (const group of named) expect(actorNames).toContain(group.displayName);
    });

    it('reports only the cards assigned to the members who hold the team role', async () => {
      const [teamActor] = history.actors;
      const teamUserId = actorIds.get(teamActor?.id ?? '') ?? '';
      const roleId = await seedRole(api, demo.organizationId, `Команда ${randomUUID()}`, [
        'board:view',
      ]);
      await api.prisma.membership.update({
        where: {
          organizationId_userId: { organizationId: demo.organizationId, userId: teamUserId },
        },
        data: { customRoleId: roleId },
      });

      const response = await reader.http.get(flowPath(demo, { roleId }));

      expect(response.status).toBe(200);
      const report = flowReportSchema.parse(response.body);
      const expected = expectedReport(
        history,
        demo.boardId,
        dayOffset(HISTORY_DAYS - 1),
        dayOffset(0),
        { actorIds, teamActorIds: new Set([teamUserId]) },
      );
      expect(report).toEqual(expected);
      expect(report.leadTime.count).toBeGreaterThan(0);
      expect(report.byAssignee.map((group) => group.userId)).toEqual([teamUserId]);
    });

    it('counts a single day', async () => {
      const day = dayOffset(10);

      const response = await reader.http.get(flowPath(demo, { from: day, to: day }));

      expect(response.status).toBe(200);
      expect(flowReportSchema.parse(response.body).throughput.daily).toHaveLength(1);
    });

    it('answers a period of the longest length and refuses one day more', async () => {
      const longest = await reader.http.get(
        flowPath(demo, { from: dayOffset(ANALYTICS_MAX_RANGE_DAYS), to: dayOffset(0) }),
      );
      const tooLong = await reader.http.get(
        flowPath(demo, { from: dayOffset(ANALYTICS_MAX_RANGE_DAYS + 1), to: dayOffset(0) }),
      );

      expect(longest.status).toBe(200);
      expect(tooLong.status).toBe(400);
      expect(errorCodeOf(tooLong.body)).toBe('VALIDATION_FAILED');
    });

    it('is empty for a team role nobody holds', async () => {
      const roleId = await seedRole(api, demo.organizationId, `Команда ${randomUUID()}`, [
        'projects:view',
      ]);

      const response = await reader.http.get(flowPath(demo, { roleId }));

      expect(response.status).toBe(200);
      const report = flowReportSchema.parse(response.body);
      expect(report.byAssignee).toEqual([]);
      expect(report.leadTime.count).toBe(0);
    });
  });

  describe('the demo history command', () => {
    it('replaces the demo project on a rerun instead of adding a second one', async () => {
      const again = await writeDemoHistory(api.prisma, history);

      expect(again.organizationId).toBe(demo.organizationId);
      const projects = await api.prisma.project.findMany({
        where: { organizationId: demo.organizationId, key: DEMO_PROJECT.key },
      });
      expect(projects.map((project) => project.id)).toEqual([again.projectId]);
      expect(
        await api.prisma.card.count({ where: { board: { projectId: again.projectId } } }),
      ).toBe(history.cards.length);
      expect(
        await api.prisma.cardEvent.count({
          where: { card: { board: { projectId: again.projectId } } },
        }),
      ).toBe(history.events.length);
      const organizations = await api.prisma.organization.count({
        where: { slug: DEMO_ORGANIZATION.slug },
      });
      expect(organizations).toBe(1);
      demo = again;
    });

    it('keeps the previous demo project when the owner asked for does not exist', async () => {
      await expect(
        writeDemoHistory(api.prisma, history, { ownerEmail: `nobody-${randomUUID()}@example.com` }),
      ).rejects.toThrow('DEMO_HISTORY_OWNER_EMAIL');

      expect(await api.prisma.project.count({ where: { id: demo.projectId } })).toBe(1);
    });
  });

  describe('access', () => {
    let other: TestWorkspace;

    beforeAll(async () => {
      other = await seedWorkspace(api);
    });

    it('refuses a project of another organization with 403, as for any foreign resource', async () => {
      const response = await other.owner.http.get(
        flowPath({ organizationId: other.organizationId, projectId: demo.projectId }),
      );

      expect(response.status).toBe(403);
      expect(errorCodeOf(response.body)).toBe('FORBIDDEN');
    });

    it('refuses an unknown project with the same 403', async () => {
      const response = await other.owner.http.get(
        flowPath({ organizationId: other.organizationId, projectId: randomUUID() }),
      );

      expect(response.status).toBe(403);
      expect(errorCodeOf(response.body)).toBe('FORBIDDEN');
    });

    it('refuses a member of another organization asking for the demo organization', async () => {
      const response = await other.owner.http.get(flowPath(demo));

      expect(response.status).toBe(403);
    });

    it('refuses a plain member and a viewer: the system roles have no projects:view', async () => {
      const member = await seedMember(api, demo, { role: 'member' });
      const viewer = await seedMember(api, demo, { role: 'viewer' });

      expect((await member.http.get(flowPath(demo))).status).toBe(403);
      expect((await viewer.http.get(flowPath(demo))).status).toBe(403);
    });

    it('lets a member whose custom role has projects:view read the report', async () => {
      const roleId = await seedRole(api, demo.organizationId, `Аналитик ${randomUUID()}`, [
        'projects:view',
      ]);
      const analyst = await seedMember(api, demo, { role: 'member', customRoleId: roleId });

      const response = await analyst.http.get(flowPath(demo));

      expect(response.status).toBe(200);
    });

    it('refuses a member whose custom role has no projects:view', async () => {
      const roleId = await seedRole(api, demo.organizationId, `Без проектов ${randomUUID()}`, [
        'board:view',
      ]);
      const member: TestMember = await seedMember(api, demo, {
        role: 'member',
        customRoleId: roleId,
      });

      const response = await member.http.get(flowPath(demo));

      expect(response.status).toBe(403);
    });

    it('refuses a request without a token with 401', async () => {
      const response = await reader.http.get(flowPath(demo)).set('Authorization', '');

      expect(response.status).toBe(401);
    });

    it.each([
      ['no project', { projectId: '' }],
      ['a project that is not a uuid', { projectId: 'p1' }],
      ['a date that does not exist', { from: '2026-02-30' }],
      ['a period that ends before it starts', { from: dayOffset(0), to: dayOffset(5) }],
      ['an unknown query key', { limit: '5' }],
    ])('answers 400 for %s', async (_name, query) => {
      const response = await reader.http.get(flowPath(demo, query));

      expect(response.status).toBe(400);
      expect(errorCodeOf(response.body)).toBe('VALIDATION_FAILED');
    });
  });

  describe('the assignee of a card', () => {
    let workspace: TestWorkspace;
    let teammate: TestMember;
    let report: FlowReport;

    beforeAll(async () => {
      workspace = await seedWorkspace(api);
      teammate = await workspace.addMember('member');
      const board = await createBoard(workspace.owner.http, workspace.projectId);
      const todo = await createColumn(workspace.owner.http, board.id);
      const done = await createColumn(workspace.owner.http, board.id, { afterColumnId: todo.id });
      const assigned = await createCard(workspace.owner.http, board.id, todo.id, {
        assigneeId: teammate.userId,
      });
      const unassigned = await createCard(workspace.owner.http, board.id, todo.id);
      const movedUnassigned = await workspace.owner.http
        .post(`/boards/${board.id}/cards/${unassigned.id}/move`)
        .send({ toColumnId: done.id, expectedVersion: unassigned.version });
      const movedAssigned = await workspace.owner.http
        .post(`/boards/${board.id}/cards/${assigned.id}/move`)
        .send({ toColumnId: done.id, expectedVersion: assigned.version });
      expect([movedUnassigned.status, movedAssigned.status]).toEqual([200, 200]);
      const today = isoDateOf(new Date());
      const response = await workspace.owner.http.get(
        flowPath(workspace, { from: dayOffset(1), to: today }),
      );
      report = flowReportSchema.parse(response.body);
    });

    it('groups the closed cards by the assignee of the card, not by the member who moved them', () => {
      const group = report.byAssignee.find((entry) => entry.userId === teammate.userId);

      expect(group).toMatchObject({ displayName: 'Тестовый пользователь', completed: 1 });
      expect(
        report.byAssignee.find((entry) => entry.userId === workspace.owner.userId),
      ).toBeUndefined();
    });

    it('puts a card nobody took into the group without an assignee', () => {
      const group = report.byAssignee.find((entry) => entry.userId === null);

      expect(group).toMatchObject({ displayName: null, completed: 1 });
    });
  });

  describe('a period with too many events', () => {
    let workspace: TestWorkspace;
    let boardId: string;

    beforeAll(async () => {
      workspace = await seedWorkspace(api);
      const board = await createBoard(workspace.owner.http, workspace.projectId);
      boardId = board.id;
      const todo = await createColumn(workspace.owner.http, board.id);
      const done = await createColumn(workspace.owner.http, board.id, { afterColumnId: todo.id });
      const card = await createCard(workspace.owner.http, board.id, todo.id);
      const startedAt = new Date(Date.now() - DAY_MS).toISOString();
      for (let first = 1; first <= MAX_FLOW_EVENTS + 1; first += EVENTS_PER_INSERT) {
        const last = Math.min(first + EVENTS_PER_INSERT - 1, MAX_FLOW_EVENTS + 1);
        await api.prisma.$executeRaw`
          INSERT INTO card_events (id, card_id, board_id, type, from_column_id, to_column_id, occurred_at)
          SELECT gen_random_uuid(), ${card.id}::uuid, ${board.id}::uuid, 'moved'::card_event_type,
                 ${todo.id}::uuid, ${done.id}::uuid,
                 ${startedAt}::timestamptz + n * interval '1 millisecond'
          FROM generate_series(${first}::int, ${last}::int) AS n`;
      }
    });

    afterAll(async () => {
      await api.prisma.cardEvent.deleteMany({ where: { boardId } });
    });

    it('answers 422 ANALYTICS_RANGE_TOO_LARGE and nothing about the events', async () => {
      const today = isoDateOf(new Date());

      const response = await workspace.owner.http.get(
        flowPath(workspace, { from: dayOffset(2), to: today }),
      );

      expect(response.status).toBe(422);
      expect(errorCodeOf(response.body)).toBe('ANALYTICS_RANGE_TOO_LARGE');
      expect(JSON.stringify(response.body)).not.toContain(String(MAX_FLOW_EVENTS));
    });
  });
});
