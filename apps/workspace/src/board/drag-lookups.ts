import type { BoardState } from './board-state';
import type { DragLookup } from './board-announcements';

export interface DragLookups {
  readonly lookupCard: DragLookup;
  readonly lookupPlace: DragLookup;
}

/**
 * Descriptions for screen reader announcements; board state is read at event time, so announcements
 * are not recreated on board changes.
 */
export function createDragLookups(readState: () => BoardState | undefined): DragLookups {
  const lookupCard: DragLookup = (id) => {
    const state = readState();
    const card = state?.cards.entities[id];
    if (state === undefined || card === undefined) return null;
    const ids = state.cardIdsByColumn[card.columnId] ?? [];
    return {
      key: card.key,
      title: card.title,
      columnName: state.columns.entities[card.columnId]?.name ?? '',
      position: ids.indexOf(id) + 1,
      total: ids.length,
    };
  };

  const lookupPlace: DragLookup = (id) => {
    const state = readState();
    if (state === undefined) return null;
    const card = lookupCard(id);
    if (card !== null) return card;
    const column = state.columns.entities[id];
    if (column === undefined) return null;
    const total = state.cardIdsByColumn[id]?.length ?? 0;
    return { key: '', title: '', columnName: column.name, position: total + 1, total: total + 1 };
  };

  return { lookupCard, lookupPlace };
}
