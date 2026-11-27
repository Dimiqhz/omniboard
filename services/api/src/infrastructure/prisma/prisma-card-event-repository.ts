import type {
  CardEventRecord,
  CardEventRepository,
} from '../../application/kanban-unit-of-work.port.js';
import type { Prisma } from './generated/client.js';

export class PrismaCardEventRepository implements CardEventRepository {
  constructor(private readonly db: Prisma.TransactionClient) {}

  async append(event: CardEventRecord): Promise<void> {
    await this.db.cardEvent.create({
      data: {
        id: event.id,
        cardId: event.cardId,
        boardId: event.boardId,
        type: event.type,
        fromColumnId: event.fromColumnId,
        toColumnId: event.toColumnId,
        actorId: event.actorId,
        changedFields: [...event.changedFields],
        occurredAt: event.occurredAt,
      },
    });
  }
}
