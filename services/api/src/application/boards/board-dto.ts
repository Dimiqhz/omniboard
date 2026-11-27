import type { Board as BoardDto } from '@omniboard/contracts';
import type { Board } from '../../domain/board/board.js';

export function toBoardDto(board: Board): BoardDto {
  return {
    id: board.id,
    projectId: board.projectId,
    name: board.name,
    createdAt: board.createdAt.toISOString(),
    updatedAt: board.updatedAt.toISOString(),
  };
}
