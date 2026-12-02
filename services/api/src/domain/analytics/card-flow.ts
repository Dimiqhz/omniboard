import type { BoardStages, FlowCard, FlowEvent } from './flow-types.js';

/** The card entered `columnId` at `at`. */
export interface CardPosition {
  readonly at: Date;
  readonly columnId: string;
}

/** The path of one card through the columns of its board. */
export interface CardFlow {
  readonly card: FlowCard;
  /** Column entries in time order; the first is the creation. */
  readonly positions: readonly CardPosition[];
  /**
   * Time of the first move out of the first column, or of creation for a card created outside it.
   */
  readonly startedAt: Date | null;
  /** When the card last entered the done column, if it is still there at the end of the history. */
  readonly completedAt: Date | null;
}

function byTimeThenId(left: FlowEvent, right: FlowEvent): number {
  const byTime = left.occurredAt.getTime() - right.occurredAt.getTime();
  if (byTime !== 0) return byTime;
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

/**
 * Returns the card's events ordered by `(occurredAt, id)`, each id once, so duplicate reads have no
 * effect.
 */
function orderedEventsOf(cardId: string, events: readonly FlowEvent[]): readonly FlowEvent[] {
  const own = new Map<string, FlowEvent>();
  for (const event of events) {
    if (event.cardId === cardId) own.set(event.id, event);
  }
  return [...own.values()].toSorted(byTimeThenId);
}

/**
 * Returns the column the card was created in, from its creation event or else the source of its
 * first move.
 */
function initialColumnOf(card: FlowCard, events: readonly FlowEvent[]): string {
  const created = events.find((event) => event.type === 'created');
  if (created?.toColumnId != null) return created.toColumnId;
  const firstMove = events.find((event) => event.type === 'moved');
  return firstMove?.fromColumnId ?? card.columnId;
}

function startOf(
  card: FlowCard,
  initialColumnId: string,
  events: readonly FlowEvent[],
  stages: BoardStages,
): Date | null {
  if (initialColumnId !== stages.firstColumnId) return card.createdAt;
  const leaving = events.find(
    (event) => event.type === 'moved' && event.fromColumnId === stages.firstColumnId,
  );
  return leaving?.occurredAt ?? null;
}

/**
 * Pure projection of a card's events into its path through the columns; `events` may be unordered
 * and contain duplicates or other cards' events. A card is completed only if the last column it
 * entered is done.
 */
export function projectCardFlow(
  card: FlowCard,
  events: readonly FlowEvent[],
  stages: BoardStages,
): CardFlow {
  const own = orderedEventsOf(card.id, events);
  const initialColumnId = initialColumnOf(card, own);
  const positions: CardPosition[] = [{ at: card.createdAt, columnId: initialColumnId }];
  for (const event of own) {
    if (event.type === 'moved' && event.toColumnId !== null) {
      positions.push({ at: event.occurredAt, columnId: event.toColumnId });
    }
  }
  const last = positions.at(-1);
  const isDone =
    last !== undefined && stages.doneColumnId !== null && last.columnId === stages.doneColumnId;
  return {
    card,
    positions,
    startedAt: startOf(card, initialColumnId, own, stages),
    completedAt: isDone ? last.at : null,
  };
}
