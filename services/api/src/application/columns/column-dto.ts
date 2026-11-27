import type { Column as ColumnDto } from '@omniboard/contracts';
import type { Column } from '../../domain/column/column.js';

export function toColumnDto(column: Column): ColumnDto {
  return {
    id: column.id,
    boardId: column.boardId,
    name: column.name,
    wipLimit: column.wipLimit,
    rank: column.rank,
  };
}
