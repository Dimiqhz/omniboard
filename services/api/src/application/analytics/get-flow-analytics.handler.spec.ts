import { describe, expect, it } from 'vitest';
import type { FlowCard, FlowColumn, FlowEvent } from '../../domain/analytics/flow-types.js';
import { AnalyticsRangeTooLargeError } from '../../domain/errors/analytics-range-too-large.error.js';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import { InMemoryCardFlowSource } from '../testing/in-memory-card-flow-source.fake.js';
import { MAX_FLOW_EVENTS } from './card-flow-source.port.js';
import { GetFlowAnalyticsHandler } from './get-flow-analytics.handler.js';
import { GetFlowAnalyticsQuery } from './get-flow-analytics.query.js';

const ORG = '10000000-0000-4000-8000-000000000001';
const OTHER_ORG = '10000000-0000-4000-8000-000000000002';
const PROJECT = '20000000-0000-4000-8000-000000000001';
const BOARD = '30000000-0000-4000-8000-000000000001';
const TODO = '40000000-0000-4000-8000-000000000001';
const DOING = '40000000-0000-4000-8000-000000000002';
const DONE = '40000000-0000-4000-8000-000000000003';
const ROLE = '50000000-0000-4000-8000-000000000001';
const ANNA = '60000000-0000-4000-8000-000000000001';
const PAVEL = '60000000-0000-4000-8000-000000000002';

const columns: FlowColumn[] = [
  { id: TODO, boardId: BOARD, name: 'Бэклог', rank: 'G', wipLimit: null },
  { id: DOING, boardId: BOARD, name: 'В работе', rank: 'V', wipLimit: 2 },
  { id: DONE, boardId: BOARD, name: 'Готово', rank: 'k', wipLimit: null },
];

const at = (day: number, hour: number): Date => new Date(Date.UTC(2026, 10, day, hour));

let eventNumber = 0;
function event(cardId: string, from: string | null, to: string, occurredAt: Date): FlowEvent {
  eventNumber += 1;
  return {
    id: `70000000-0000-4000-8000-${String(eventNumber).padStart(12, '0')}`,
    cardId,
    type: from === null ? 'created' : 'moved',
    fromColumnId: from,
    toColumnId: to,
    occurredAt,
  };
}

function card(id: string, assigneeId: string | null, columnId: string, createdAt: Date): FlowCard {
  return { id, boardId: BOARD, columnId, createdAt, archivedAt: null, assigneeId };
}

/** Anna's card is finished on the 3rd, Pavel's is in progress, and a third has no assignee. */
function setup() {
  const source = new InMemoryCardFlowSource();
  source.projects.set(PROJECT, { organizationId: ORG, columns });
  source.cards.push(
    card('a1', ANNA, DONE, at(1, 9)),
    card('p1', PAVEL, DOING, at(2, 9)),
    card('n1', null, TODO, at(2, 10)),
  );
  source.events.push(
    event('a1', null, TODO, at(1, 9)),
    event('a1', TODO, DOING, at(2, 9)),
    event('a1', DOING, DONE, at(3, 9)),
    event('p1', null, TODO, at(2, 9)),
    event('p1', TODO, DOING, at(3, 9)),
    event('n1', null, TODO, at(2, 10)),
  );
  source.teams.set(`${ORG}:${ROLE}`, [ANNA]);
  source.displayNames.set(ANNA, 'Анна Смирнова');
  source.displayNames.set(PAVEL, 'Павел Орлов');
  return { source, handler: new GetFlowAnalyticsHandler(source) };
}

function ask(extra: { roleId?: string; projectId?: string; organizationId?: string } = {}) {
  const { organizationId = ORG, projectId = PROJECT, roleId } = extra;
  return new GetFlowAnalyticsQuery(organizationId, {
    projectId,
    from: '2026-11-01',
    to: '2026-11-05',
    ...(roleId === undefined ? {} : { roleId }),
  });
}

describe('GetFlowAnalyticsHandler', () => {
  it('builds the report of the project for the period', async () => {
    const { handler } = setup();

    const report = await handler.execute(ask());

    expect(report.throughput.daily.map((day) => day.completed)).toEqual([0, 0, 1, 0, 0]);
    expect(report.wipByColumn).toEqual([
      { columnId: TODO, count: 1, wipLimit: null },
      { columnId: DOING, count: 1, wipLimit: 2 },
      { columnId: DONE, count: 1, wipLimit: null },
    ]);
    expect(report.columns.map((column) => [column.name, column.isDone])).toEqual([
      ['Бэклог', false],
      ['В работе', false],
      ['Готово', true],
    ]);
  });

  it('names the assignees and groups the cards without one', async () => {
    const { handler } = setup();

    const report = await handler.execute(ask());

    expect(
      report.byAssignee.map((row) => [row.displayName, row.completed, row.inProgress]),
    ).toEqual([
      ['Анна Смирнова', 1, 0],
      ['Павел Орлов', 0, 1],
    ]);
  });

  it('asks the source for the whole period and the first column of every board', async () => {
    const { source, handler } = setup();

    await handler.execute(ask());

    expect(source.requests).toEqual([
      {
        boardIds: [BOARD],
        firstColumnIds: [TODO],
        startsAt: new Date('2026-11-01T00:00:00.000Z'),
        endsAt: new Date('2026-11-06T00:00:00.000Z'),
        maxEvents: MAX_FLOW_EVENTS,
      },
    ]);
  });

  it('counts only the cards of the members who hold the team role', async () => {
    const { handler } = setup();

    const report = await handler.execute(ask({ roleId: ROLE }));

    expect(report.byAssignee.map((row) => row.userId)).toEqual([ANNA]);
    expect(report.wipByColumn.map((column) => column.count)).toEqual([0, 0, 1]);
  });

  it('gives an empty report for a role nobody holds', async () => {
    const { handler } = setup();

    const report = await handler.execute(ask({ roleId: '50000000-0000-4000-8000-0000000000ff' }));

    expect(report.byAssignee).toEqual([]);
    expect(report.throughput.daily.every((day) => day.completed === 0)).toBe(true);
  });

  it('refuses a project of another organization with the same error as a missing resource', async () => {
    const { handler } = setup();

    await expect(handler.execute(ask({ organizationId: OTHER_ORG }))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(
      handler.execute(ask({ projectId: '20000000-0000-4000-8000-0000000000ff' })),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('refuses a period that holds more events than the limit', async () => {
    const { source, handler } = setup();
    const created = at(1, 9);
    for (let index = 0; index <= MAX_FLOW_EVENTS; index += 1) {
      source.events.push(event('a1', TODO, DOING, new Date(created.getTime() + index)));
    }

    await expect(handler.execute(ask())).rejects.toBeInstanceOf(AnalyticsRangeTooLargeError);
  });

  it('accepts exactly the limit', async () => {
    const { source, handler } = setup();
    source.events.length = 0;
    const created = at(1, 9);
    for (let index = 0; index < MAX_FLOW_EVENTS; index += 1) {
      source.events.push(event('a1', TODO, DOING, new Date(created.getTime() + index)));
    }

    await expect(handler.execute(ask())).resolves.toBeDefined();
  });

  it('reports a project whose boards have no columns as empty', async () => {
    const { source, handler } = setup();
    source.projects.set(PROJECT, { organizationId: ORG, columns: [] });

    const report = await handler.execute(ask());

    expect(report.columns).toEqual([]);
    expect(report.throughput.daily).toHaveLength(5);
  });
});
