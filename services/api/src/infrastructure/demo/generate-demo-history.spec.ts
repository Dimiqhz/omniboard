import { afterEach, describe, expect, it, vi } from 'vitest';
import { boardStages } from '../../domain/analytics/board-stages.js';
import { buildFlowReport } from '../../domain/analytics/build-flow-report.js';
import { projectCardFlow } from '../../domain/analytics/card-flow.js';
import { flowPeriod } from '../../domain/analytics/flow-period.js';
import type { FlowCard, FlowColumn, FlowEvent } from '../../domain/analytics/flow-types.js';
import { rankBetween } from '../../domain/rank/fractional-rank.js';
import type { DemoHistory } from './demo-history.js';
import { DEMO_HISTORY_DAYS, generateDemoHistory } from './generate-demo-history.js';

const NOW = new Date('2026-12-01T15:30:00.000Z');
const SEED = 20_261_201;
const DAY_MS = 86_400_000;
const BOARD = 'demo-board';

afterEach(() => {
  vi.restoreAllMocks();
});

function flowInput(history: DemoHistory) {
  const columns: FlowColumn[] = history.columns.map((column) => ({ ...column, boardId: BOARD }));
  const cards: FlowCard[] = history.cards.map((card) => ({
    id: card.id,
    boardId: BOARD,
    columnId: card.columnId,
    createdAt: card.createdAt,
    archivedAt: card.archivedAt,
    assigneeId: card.assigneeId,
  }));
  const events: FlowEvent[] = history.events.flatMap((event) =>
    event.type === 'updated' ? [] : [{ ...event, type: event.type }],
  );
  return { columns, cards, events };
}

describe('generateDemoHistory', () => {
  const history = generateDemoHistory(SEED, NOW);

  it('is the same for the same seed and moment, and different for another seed', () => {
    expect(generateDemoHistory(SEED, NOW)).toEqual(history);
    expect(generateDemoHistory(SEED + 1, NOW)).not.toEqual(history);
  });

  it('uses neither an unseeded random source nor the clock', () => {
    const random = vi.spyOn(Math, 'random');
    const clock = vi.spyOn(Date, 'now');

    generateDemoHistory(SEED, NOW);

    expect(random).not.toHaveBeenCalled();
    expect(clock).not.toHaveBeenCalled();
  });

  it('has between five and eight distinct people with demo addresses', () => {
    for (const seed of [1, 2, 3, 4, 5, SEED]) {
      const { actors } = generateDemoHistory(seed, NOW);
      expect(actors.length).toBeGreaterThanOrEqual(5);
      expect(actors.length).toBeLessThanOrEqual(8);
      expect(new Set(actors.map((actor) => actor.email)).size).toBe(actors.length);
      expect(new Set(actors.map((actor) => actor.id)).size).toBe(actors.length);
      expect(actors.every((actor) => actor.email.endsWith('@demo.omniboard.test'))).toBe(true);
    }
  });

  it('has valid, increasing column ranks, the last column done, and WIP limits on the middle ones', () => {
    const ranks = history.columns.map((column) => column.rank);

    expect(history.columns.map((column) => column.name)).toEqual([
      'Бэклог',
      'В работе',
      'Проверка',
      'Готово',
    ]);
    expect(ranks).toEqual(ranks.toSorted());
    expect(() => {
      ranks.forEach((rank) => rankBetween(rank, null));
    }).not.toThrow();
    expect(history.columns.map((column) => column.wipLimit)).toEqual([null, 8, 5, null]);
  });

  it('covers the last 90 days up to now and no later', () => {
    const first = new Date('2026-12-01T00:00:00.000Z').getTime() - (DEMO_HISTORY_DAYS - 1) * DAY_MS;
    const times = history.events.map((event) => event.occurredAt.getTime());

    expect(Math.min(...times)).toBeGreaterThanOrEqual(first);
    expect(Math.max(...times)).toBeLessThanOrEqual(NOW.getTime());
    expect(history.events.length).toBeGreaterThan(300);
  });

  it('orders events by time and every card by creation first', () => {
    const times = history.events.map((event) => event.occurredAt.getTime());
    expect(times).toEqual(times.toSorted((left, right) => left - right));
    expect(new Set(history.events.map((event) => event.id)).size).toBe(history.events.length);

    for (const card of history.cards) {
      const own = history.events.filter((event) => event.cardId === card.id);
      expect(own[0]?.type).toBe('created');
      expect(own.filter((event) => event.type === 'created')).toHaveLength(1);
      expect(own[0]?.occurredAt).toEqual(card.createdAt);
    }
  });

  it('moves a card only between columns of the board, each move starting where the last one ended', () => {
    const columnIds = new Set(history.columns.map((column) => column.id));
    const [backlog] = history.columns;
    const position = new Map<string, string>();

    for (const event of history.events) {
      if (event.type === 'created') {
        expect(event.toColumnId).toBe(backlog?.id);
        position.set(event.cardId, event.toColumnId ?? '');
      } else if (event.type === 'moved') {
        expect(event.fromColumnId).toBe(position.get(event.cardId));
        expect(event.toColumnId).not.toBe(event.fromColumnId);
        expect(columnIds.has(event.toColumnId ?? '')).toBe(true);
        position.set(event.cardId, event.toColumnId ?? '');
      } else {
        expect(event.fromColumnId).toBeNull();
        expect(event.changedFields.length).toBeGreaterThan(0);
      }
    }
    for (const card of history.cards) expect(card.columnId).toBe(position.get(card.id));
  });

  it('has an actor from the team on every event', () => {
    const actorIds = new Set(history.actors.map((actor) => actor.id));

    expect(history.events.every((event) => actorIds.has(event.actorId))).toBe(true);
    expect(new Set(history.events.map((event) => event.actorId)).size).toBe(history.actors.length);
  });

  it('never exceeds the WIP limits of the columns it sets', () => {
    const counts = new Map<string, number>();
    const limits = new Map(history.columns.map((column) => [column.id, column.wipLimit]));
    const bump = (columnId: string | null, by: number) => {
      if (columnId === null) return;
      const next = (counts.get(columnId) ?? 0) + by;
      counts.set(columnId, next);
      const limit = limits.get(columnId);
      if (by > 0 && limit != null) expect(next).toBeLessThanOrEqual(limit);
    };

    for (const event of history.events) {
      bump(event.fromColumnId, -1);
      bump(event.toColumnId, 1);
    }
  });

  it('keeps ranks valid and unique inside a column, and versions equal to the events', () => {
    for (const column of history.columns) {
      const ranks = history.cards
        .filter((card) => card.columnId === column.id)
        .map((card) => card.rank);
      expect(new Set(ranks).size).toBe(ranks.length);
      for (const rank of ranks) expect(() => rankBetween(rank, null)).not.toThrow();
    }
    for (const card of history.cards) {
      const own = history.events.filter((event) => event.cardId === card.id);
      expect(card.version).toBe(own.length);
      expect(card.updatedAt.getTime()).toBeGreaterThanOrEqual(card.createdAt.getTime());
    }
  });

  it('gives cards plausible Russian titles that are not repeated', () => {
    const titles = history.cards.map((card) => card.title);

    expect(new Set(titles).size).toBe(titles.length);
    expect(titles.every((title) => /[А-Яа-яЁё]{4}/.test(title) && title.length <= 120)).toBe(true);
    expect(history.cards.some((card) => card.description !== '')).toBe(true);
    expect(history.cards.some((card) => card.assigneeId === null)).toBe(true);
    expect(history.cards.some((card) => card.archivedAt !== null)).toBe(true);
  });

  it('gives completed cards a cycle time of hours to a few weeks', () => {
    const { columns, cards, events } = flowInput(history);
    const stages = boardStages(BOARD, columns);
    if (stages === undefined) throw new Error('the board has columns');
    const flows = cards.map((card) => projectCardFlow(card, events, stages));
    const cycleDays = flows.flatMap((flow) =>
      flow.completedAt === null || flow.startedAt === null
        ? []
        : [(flow.completedAt.getTime() - flow.startedAt.getTime()) / DAY_MS],
    );
    const median =
      cycleDays.toSorted((left, right) => left - right)[Math.floor(cycleDays.length / 2)] ?? 0;

    expect(cycleDays.length).toBeGreaterThan(40);
    expect(Math.min(...cycleDays)).toBeGreaterThan(0);
    expect(Math.max(...cycleDays)).toBeLessThan(40);
    expect(median).toBeGreaterThan(1);
    expect(median).toBeLessThan(10);
  });

  it('is a history the flow report can be built from, with every day counted', () => {
    const { columns, cards, events } = flowInput(history);
    const period = flowPeriod('2026-09-03', '2026-12-01');

    const report = buildFlowReport({ period, columns, cards, events, displayNames: new Map() });

    expect(period.dates).toHaveLength(DEMO_HISTORY_DAYS);
    const completed = report.throughput.daily.reduce((sum, day) => sum + day.completed, 0);
    expect(completed).toBe(report.leadTime.count);
    expect(completed).toBeGreaterThan(40);
    const lastDay = report.cumulativeFlow.series.reduce(
      (sum, entry) => sum + (entry.counts.at(-1) ?? 0),
      0,
    );
    expect(lastDay).toBe(cards.filter((card) => card.archivedAt === null).length);
    expect(report.byAssignee.length).toBeGreaterThan(4);
  });
});

describe('generateDemoHistory edge cases', () => {
  it('covers only the days asked for', () => {
    const week = generateDemoHistory(SEED, NOW, 7);
    const first = new Date('2026-11-25T00:00:00.000Z').getTime();

    expect(
      Math.min(...week.events.map((event) => event.occurredAt.getTime())),
    ).toBeGreaterThanOrEqual(first);
  });

  it('puts no event after a "now" that falls before the working day starts', () => {
    const early = new Date('2026-12-01T03:00:00.000Z');

    const history = generateDemoHistory(SEED, early);

    expect(history.events.every((event) => event.occurredAt <= early)).toBe(true);
  });

  it('gives an empty history for zero days', () => {
    expect(generateDemoHistory(SEED, NOW, 0).events).toEqual([]);
  });
});
