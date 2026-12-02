import { describe, expect, it } from 'vitest';
import { projectCardFlow } from './card-flow.js';
import type { BoardStages, FlowCard, FlowEvent } from './flow-types.js';

const BOARD = 'board-1';
const TODO = 'todo';
const DOING = 'doing';
const DONE = 'done';
const STAGES: BoardStages = { boardId: BOARD, firstColumnId: TODO, doneColumnId: DONE };

const at = (day: number, hour = 10): Date => new Date(Date.UTC(2026, 10, day, hour));

function cardOf(overrides: Partial<FlowCard> = {}): FlowCard {
  return {
    id: 'card-1',
    boardId: BOARD,
    columnId: TODO,
    createdAt: at(1),
    archivedAt: null,
    assigneeId: null,
    ...overrides,
  };
}

let eventCounter = 0;
function event(
  type: FlowEvent['type'],
  from: string | null,
  to: string | null,
  occurredAt: Date,
  overrides: Partial<FlowEvent> = {},
): FlowEvent {
  eventCounter += 1;
  return {
    id: `e${String(eventCounter).padStart(4, '0')}`,
    cardId: 'card-1',
    type,
    fromColumnId: from,
    toColumnId: to,
    occurredAt,
    ...overrides,
  };
}

describe('projectCardFlow', () => {
  it('starts at the first move out of the first column and completes on entering done', () => {
    const events = [
      event('created', null, TODO, at(1)),
      event('moved', TODO, DOING, at(2)),
      event('moved', DOING, DONE, at(4)),
    ];

    const flow = projectCardFlow(cardOf({ columnId: DONE }), events, STAGES);

    expect(flow.startedAt).toEqual(at(2));
    expect(flow.completedAt).toEqual(at(4));
    expect(flow.positions.map((position) => position.columnId)).toEqual([TODO, DOING, DONE]);
  });

  it('is neither started nor completed while the card has not left the first column', () => {
    const flow = projectCardFlow(cardOf(), [event('created', null, TODO, at(1))], STAGES);

    expect(flow.startedAt).toBeNull();
    expect(flow.completedAt).toBeNull();
  });

  it('keeps the first start when the card returns to the first column and leaves again', () => {
    const events = [
      event('created', null, TODO, at(1)),
      event('moved', TODO, DOING, at(2)),
      event('moved', DOING, TODO, at(3)),
      event('moved', TODO, DOING, at(5)),
    ];

    expect(projectCardFlow(cardOf({ columnId: DOING }), events, STAGES).startedAt).toEqual(at(2));
  });

  it('completes at the last entry into done when the card came back from done and re-entered', () => {
    const events = [
      event('created', null, TODO, at(1)),
      event('moved', TODO, DOING, at(2)),
      event('moved', DOING, DONE, at(3)),
      event('moved', DONE, DOING, at(4)),
      event('moved', DOING, DONE, at(6)),
    ];

    const flow = projectCardFlow(cardOf({ columnId: DONE }), events, STAGES);

    expect(flow.completedAt).toEqual(at(6));
    expect(flow.startedAt).toEqual(at(2));
  });

  it('does not complete a card that left done and stayed out', () => {
    const events = [
      event('created', null, TODO, at(1)),
      event('moved', TODO, DONE, at(2)),
      event('moved', DONE, DOING, at(3)),
    ];

    expect(projectCardFlow(cardOf({ columnId: DOING }), events, STAGES).completedAt).toBeNull();
  });

  it('starts a card created outside the first column when it is created', () => {
    const events = [event('created', null, DOING, at(1)), event('moved', DOING, DONE, at(3))];

    const flow = projectCardFlow(cardOf({ columnId: DONE }), events, STAGES);

    expect(flow.startedAt).toEqual(at(1));
    expect(flow.completedAt).toEqual(at(3));
  });

  it('derives the first column from the first move when the creation event is not in the input', () => {
    const events = [event('moved', TODO, DOING, at(2))];

    const flow = projectCardFlow(cardOf({ columnId: DOING }), events, STAGES);

    expect(flow.positions.map((position) => position.columnId)).toEqual([TODO, DOING]);
    expect(flow.startedAt).toEqual(at(2));
  });

  it('takes the current column of a card without events', () => {
    const flow = projectCardFlow(cardOf({ columnId: DOING }), [], STAGES);

    expect(flow.positions).toEqual([{ at: at(1), columnId: DOING }]);
    expect(flow.startedAt).toEqual(at(1));
  });

  it('is the same for any order of events, duplicates and events of other cards', () => {
    const created = event('created', null, TODO, at(1));
    const toDoing = event('moved', TODO, DOING, at(2));
    const toDone = event('moved', DOING, DONE, at(4));
    const foreign = event('moved', TODO, DONE, at(3), { cardId: 'card-2' });
    const card = cardOf({ columnId: DONE });

    const ordered = projectCardFlow(card, [created, toDoing, toDone], STAGES);
    const shuffled = projectCardFlow(card, [toDone, foreign, toDoing, created, toDoing], STAGES);

    expect(shuffled).toEqual(ordered);
  });

  it('orders events with the same time by id', () => {
    const intoDoing = event('moved', TODO, DOING, at(2), { id: 'a-first' });
    const intoDone = event('moved', DOING, DONE, at(2), { id: 'b-second' });

    const flow = projectCardFlow(cardOf({ columnId: DONE }), [intoDone, intoDoing], STAGES);

    expect(flow.positions.map((position) => position.columnId)).toEqual([TODO, DOING, DONE]);
    expect(flow.completedAt).toEqual(at(2));
  });

  it('never completes on a board without a done column', () => {
    const single: BoardStages = { boardId: BOARD, firstColumnId: TODO, doneColumnId: null };

    expect(
      projectCardFlow(cardOf(), [event('created', null, TODO, at(1))], single).completedAt,
    ).toBeNull();
  });

  it('ignores updates: they do not change the column', () => {
    const events = [event('created', null, TODO, at(1)), event('moved', TODO, null, at(2))];

    expect(projectCardFlow(cardOf(), events, STAGES).positions).toHaveLength(1);
  });
});
