import type { BoardStages, FlowColumn } from './flow-types.js';

/**
 * Takes the lowest-ranked column of a board as the first and the highest-ranked as done. Returns
 * `undefined` for a board without columns.
 */
export function boardStages(
  boardId: string,
  columns: readonly FlowColumn[],
): BoardStages | undefined {
  const ordered = columns
    .filter((column) => column.boardId === boardId)
    .toSorted((left, right) => (left.rank < right.rank ? -1 : left.rank > right.rank ? 1 : 0));
  const first = ordered[0];
  const last = ordered.at(-1);
  if (first === undefined || last === undefined) return undefined;
  return { boardId, firstColumnId: first.id, doneColumnId: ordered.length > 1 ? last.id : null };
}
