import type { Column, MoveCardRequest } from '@omniboard/contracts';

export interface DropTarget {
  readonly columnId: string;
  /** Index in the column, not counting the moved card. */
  readonly index: number;
}

export type WipVerdict =
  { readonly allowed: true } | { readonly allowed: false; readonly message: string };

/**
 * A column accepts a card while it holds fewer cards than its limit; the server applies the same
 * rule.
 */
export function checkWipLimit(column: Column, cardsInColumn: number): WipVerdict {
  if (column.wipLimit === null || cardsInColumn < column.wipLimit) return { allowed: true };
  return {
    allowed: false,
    message: `В колонке «${column.name}» лимит ${String(column.wipLimit)}: сначала освободите место.`,
  };
}

/**
 * Neighbour ids for the request; the server assigns a rank between them. The list is the
 * destination column's ids without the moved card.
 */
export function neighboursAt(
  idsWithoutMoved: readonly string[],
  index: number,
): Pick<MoveCardRequest, 'afterCardId' | 'beforeCardId'> {
  const after = idsWithoutMoved[index - 1];
  const before = idsWithoutMoved[index];
  return {
    ...(after === undefined ? {} : { afterCardId: after }),
    ...(before === undefined ? {} : { beforeCardId: before }),
  };
}

function findColumnOf(
  cardIdsByColumn: Readonly<Record<string, readonly string[]>>,
  cardId: string,
) {
  return Object.entries(cardIdsByColumn).find(([, ids]) => ids.includes(cardId))?.[0] ?? null;
}

/**
 * Resolves the drop target (`overId` is a card or column): same column takes that card's place,
 * another column's card inserts before it, a column appends. Returns null if the position is
 * unchanged or the target is unknown.
 */
export function resolveDrop(
  cardIdsByColumn: Readonly<Record<string, readonly string[]>>,
  activeId: string,
  overId: string,
): DropTarget | null {
  const sourceColumnId = findColumnOf(cardIdsByColumn, activeId);
  const sourceIds = sourceColumnId === null ? undefined : cardIdsByColumn[sourceColumnId];
  if (sourceColumnId === null || sourceIds === undefined || activeId === overId) return null;

  const overCardColumnId = findColumnOf(cardIdsByColumn, overId);
  const columnId = overCardColumnId ?? overId;
  const targetIds = cardIdsByColumn[columnId];
  if (targetIds === undefined) return null;

  const withoutMoved = targetIds.filter((id) => id !== activeId);
  let index = withoutMoved.length;
  if (overCardColumnId !== null) {
    const overIndex = withoutMoved.indexOf(overId);
    const movesDown =
      columnId === sourceColumnId && sourceIds.indexOf(activeId) < targetIds.indexOf(overId);
    index = movesDown ? overIndex + 1 : overIndex;
  }
  if (columnId === sourceColumnId && index === sourceIds.indexOf(activeId)) return null;
  return { columnId, index };
}
