import type { Card as CardDto } from '@omniboard/contracts';
import type { Card } from '../../domain/card/card.js';

export function toCardDto(card: Card): CardDto {
  return {
    id: card.id,
    boardId: card.boardId,
    columnId: card.columnId,
    title: card.title,
    description: card.description,
    rank: card.rank,
    number: card.number,
    key: card.key,
    assigneeId: card.assigneeId,
    labels: [...card.labels],
    version: card.version,
    createdAt: card.createdAt.toISOString(),
    updatedAt: card.updatedAt.toISOString(),
  };
}
