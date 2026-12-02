import { describe, expect, it } from 'vitest';
import { boardStages } from './board-stages.js';
import type { FlowColumn } from './flow-types.js';

function column(id: string, boardId: string, rank: string): FlowColumn {
  return { id, boardId, name: id, rank, wipLimit: null };
}

describe('boardStages', () => {
  it('takes the lowest rank as the first column and the highest as done', () => {
    const columns = [
      column('done', 'b1', 'k'),
      column('todo', 'b1', 'G'),
      column('doing', 'b1', 'V'),
    ];
    expect(boardStages('b1', columns)).toEqual({
      boardId: 'b1',
      firstColumnId: 'todo',
      doneColumnId: 'done',
    });
  });

  it('compares ranks by code unit, not by locale', () => {
    const columns = [column('lower', 'b1', 'a'), column('upper', 'b1', 'Z')];
    expect(boardStages('b1', columns)).toEqual({
      boardId: 'b1',
      firstColumnId: 'upper',
      doneColumnId: 'lower',
    });
  });

  it('has no done column on a board with one column', () => {
    expect(boardStages('b1', [column('only', 'b1', 'G')])).toEqual({
      boardId: 'b1',
      firstColumnId: 'only',
      doneColumnId: null,
    });
  });

  it('looks only at the columns of the board asked for', () => {
    const columns = [column('a', 'b1', 'G'), column('b', 'b2', 'A'), column('c', 'b1', 'V')];
    expect(boardStages('b1', columns)?.doneColumnId).toBe('c');
  });

  it('gives nothing for a board without columns', () => {
    expect(boardStages('b9', [column('a', 'b1', 'G')])).toBeUndefined();
  });
});
