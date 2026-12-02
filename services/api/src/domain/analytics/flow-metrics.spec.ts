import { describe, expect, it } from 'vitest';
import { boardStages } from './board-stages.js';
import { projectCardFlow, type CardFlow } from './card-flow.js';
import {
  byAssignee,
  cumulativeFlow,
  cycleTime,
  leadTime,
  throughput,
  wipByColumn,
} from './flow-metrics.js';
import { flowPeriod } from './flow-period.js';
import type { FlowCard, FlowColumn, FlowEvent } from './flow-types.js';

const BOARD = 'board-1';
const TODO = 'todo';
const DOING = 'doing';
const DONE = 'done';
const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';

const columns: FlowColumn[] = [
  { id: DONE, boardId: BOARD, name: 'Готово', rank: 'k', wipLimit: null },
  { id: TODO, boardId: BOARD, name: 'Бэклог', rank: 'G', wipLimit: null },
  { id: DOING, boardId: BOARD, name: 'В работе', rank: 'V', wipLimit: 3 },
];
const stages = boardStages(BOARD, columns);
if (stages === undefined) throw new Error('fixture board has columns');

const at = (day: number, hour: number): Date => new Date(Date.UTC(2026, 10, day, hour));
const oct = (day: number, hour: number): Date => new Date(Date.UTC(2026, 9, day, hour));

let counter = 0;
function move(cardId: string, from: string | null, to: string, occurredAt: Date): FlowEvent {
  counter += 1;
  return {
    id: `e${String(counter).padStart(4, '0')}`,
    cardId,
    type: from === null ? 'created' : 'moved',
    fromColumnId: from,
    toColumnId: to,
    occurredAt,
  };
}

interface Story {
  readonly card: FlowCard;
  readonly events: FlowEvent[];
}

function story(
  id: string,
  createdAt: Date,
  assigneeId: string | null,
  path: readonly (readonly [string, Date])[],
  archivedAt: Date | null = null,
): Story {
  const [first, ...rest] = path;
  if (first === undefined) throw new Error('a story needs a first column');
  const events = [move(id, null, first[0], createdAt)];
  let from = first[0];
  for (const [column, when] of rest) {
    events.push(move(id, from, column, when));
    from = column;
  }
  return {
    card: { id, boardId: BOARD, columnId: from, createdAt, archivedAt, assigneeId },
    events,
  };
}

const stories: Story[] = [
  story('A', at(1, 10), U1, [
    [TODO, at(1, 10)],
    [DOING, at(2, 10)],
    [DONE, at(4, 10)],
  ]),
  story('B', at(3, 8), U1, [
    [TODO, at(3, 8)],
    [DOING, at(3, 9)],
    [DONE, at(3, 17)],
  ]),
  story('C', oct(20, 9), U2, [
    [TODO, oct(20, 9)],
    [DOING, oct(25, 9)],
    [DONE, oct(30, 9)],
  ]),
  story('D', at(1, 9), null, [
    [TODO, at(1, 9)],
    [DOING, at(1, 10)],
    [DONE, at(3, 10)],
    [DOING, at(4, 10)],
    [DONE, at(6, 10)],
  ]),
  story('E', at(2, 9), U2, [
    [TODO, at(2, 9)],
    [DOING, at(2, 10)],
    [DONE, at(5, 10)],
    [DOING, at(7, 10)],
  ]),
  story(
    'F',
    at(2, 8),
    U2,
    [
      [TODO, at(2, 8)],
      [DOING, at(2, 9)],
      [DONE, at(4, 11)],
    ],
    at(5, 9),
  ),
  story('G', at(4, 9), U2, [
    [DOING, at(4, 9)],
    [DONE, at(6, 9)],
  ]),
  story('H', at(5, 10), null, [[TODO, at(5, 10)]]),
];

const period = flowPeriod('2026-11-03', '2026-11-09');
const events = stories.flatMap((entry) => entry.events);
const cards = stories.map((entry) => entry.card);
const flows: CardFlow[] = cards.map((card) => projectCardFlow(card, events, stages));

describe('flowPeriod', () => {
  it('lists every day of the period, both ends included', () => {
    expect(period.dates).toEqual([
      '2026-11-03',
      '2026-11-04',
      '2026-11-05',
      '2026-11-06',
      '2026-11-07',
      '2026-11-08',
      '2026-11-09',
    ]);
    expect(period.startsAt).toEqual(new Date('2026-11-03T00:00:00.000Z'));
    expect(period.endsAt).toEqual(new Date('2026-11-10T00:00:00.000Z'));
  });

  it('is one day long when from equals to', () => {
    expect(flowPeriod('2026-11-03', '2026-11-03').dates).toEqual(['2026-11-03']);
  });
});

describe('throughput', () => {
  it('counts completions per day, a card that came back counted once at its last entry', () => {
    const { daily } = throughput(flows, period);

    expect(daily).toEqual([
      { date: '2026-11-03', completed: 1 },
      { date: '2026-11-04', completed: 2 },
      { date: '2026-11-05', completed: 0 },
      { date: '2026-11-06', completed: 2 },
      { date: '2026-11-07', completed: 0 },
      { date: '2026-11-08', completed: 0 },
      { date: '2026-11-09', completed: 0 },
    ]);
  });

  it('sums the days into weeks that start on Monday', () => {
    expect(throughput(flows, period).weekly).toEqual([
      { weekStart: '2026-11-02', completed: 5 },
      { weekStart: '2026-11-09', completed: 0 },
    ]);
  });

  it('counts nothing for a period without completions', () => {
    const empty = flowPeriod('2026-12-01', '2026-12-02');

    expect(throughput(flows, empty).weekly).toEqual([{ weekStart: '2026-11-30', completed: 0 }]);
  });

  it('puts a Sunday into the week that began on the previous Monday', () => {
    const sunday = flowPeriod('2026-11-08', '2026-11-08');

    expect(throughput([], sunday).weekly).toEqual([{ weekStart: '2026-11-02', completed: 0 }]);
  });
});

describe('leadTime and cycleTime', () => {
  it('measures creation to completion of the cards completed in the period', () => {
    expect(leadTime(flows, period)).toEqual({
      count: 5,
      medianHours: 51,
      p85Hours: 121,
      averageHours: 60.2,
    });
  });

  it('measures start to completion, a card created outside the first column starting at creation', () => {
    expect(cycleTime(flows, period)).toEqual({
      count: 5,
      medianHours: 48,
      p85Hours: 120,
      averageHours: 54.8,
    });
  });

  it('averages the two middle values for an even count', () => {
    const narrow = flowPeriod('2026-11-04', '2026-11-04');

    expect(leadTime(flows, narrow).medianHours).toBe(61.5);
  });

  it('gives nulls and a zero count when nothing completed', () => {
    const empty = flowPeriod('2026-12-01', '2026-12-02');

    expect(cycleTime(flows, empty)).toEqual({
      count: 0,
      medianHours: null,
      p85Hours: null,
      averageHours: null,
    });
  });
});

describe('cumulativeFlow', () => {
  const series = cumulativeFlow(flows, columns, period);
  const countsOf = (columnId: string) =>
    series.find((entry) => entry.columnId === columnId)?.counts;

  it('counts the cards of each column at the end of every day', () => {
    expect(countsOf(TODO)).toEqual([0, 0, 1, 1, 1, 1, 1]);
    expect(countsOf(DOING)).toEqual([3, 3, 2, 0, 1, 1, 1]);
    expect(countsOf(DONE)).toEqual([3, 4, 4, 6, 5, 5, 5]);
  });

  it('drops an archived card from the day it was archived and counts a card from its creation', () => {
    const total = (day: number) => series.reduce((sum, entry) => sum + (entry.counts[day] ?? 0), 0);

    expect([0, 1, 2, 3, 4].map(total)).toEqual([6, 7, 7, 7, 7]);
  });

  it('keeps the order of the columns it was given', () => {
    expect(series.map((entry) => entry.columnId)).toEqual([DONE, TODO, DOING]);
  });
});

describe('wipByColumn', () => {
  it('counts the cards that are in each column now, archived ones left out', () => {
    expect(wipByColumn(cards, columns)).toEqual([
      { columnId: DONE, count: 5, wipLimit: null },
      { columnId: TODO, count: 1, wipLimit: null },
      { columnId: DOING, count: 1, wipLimit: 3 },
    ]);
  });
});

describe('byAssignee', () => {
  it('groups by assignee with completions, cycle time median and cards in progress', () => {
    expect(byAssignee(flows, period)).toEqual([
      { userId: U2, completed: 2, medianCycleTimeHours: 49, inProgress: 1 },
      { userId: U1, completed: 2, medianCycleTimeHours: 28, inProgress: 0 },
      { userId: null, completed: 1, medianCycleTimeHours: 120, inProgress: 0 },
    ]);
  });

  it('puts the cards without an assignee into one group at the end', () => {
    const rows = byAssignee(flows, period);

    expect(rows.at(-1)?.userId).toBeNull();
    expect(rows.filter((row) => row.userId === null)).toHaveLength(1);
  });

  it('leaves out an assignee with nothing completed and nothing in progress', () => {
    const empty = flowPeriod('2026-12-01', '2026-12-02');

    expect(
      byAssignee(
        flows.filter((flow) => flow.card.id === 'H'),
        empty,
      ),
    ).toEqual([]);
  });
});
