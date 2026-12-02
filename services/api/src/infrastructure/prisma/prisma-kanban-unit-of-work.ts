import { Inject, Injectable } from '@nestjs/common';
import type {
  KanbanRepositories,
  KanbanUnitOfWork,
} from '../../application/kanban-unit-of-work.port.js';
import type { PrismaClient } from './generated/client.js';
import { PRISMA_CLIENT } from './prisma-client.provider.js';
import { PrismaBoardRepository } from './prisma-board-repository.js';
import { PrismaCardEventRepository } from './prisma-card-event-repository.js';
import { PrismaCardRepository } from './prisma-card-repository.js';
import { PrismaColumnRepository } from './prisma-column-repository.js';
import { PrismaProjectRepository } from './prisma-project-repository.js';
import {
  PrismaPlanUsageReader,
  PrismaProjectOrganizations,
} from './prisma-billing-repositories.js';
import { translatePrismaError } from './prisma-error.js';

const TRANSACTION_MAX_WAIT_MS = 2_000;
const TRANSACTION_TIMEOUT_MS = 5_000;

@Injectable()
export class PrismaKanbanUnitOfWork implements KanbanUnitOfWork {
  constructor(@Inject(PRISMA_CLIENT) private readonly client: PrismaClient) {}

  async run<T>(work: (repositories: KanbanRepositories) => Promise<T>): Promise<T> {
    try {
      return await this.client.$transaction(
        (tx) =>
          work({
            organizations: new PrismaProjectOrganizations(tx),
            usage: new PrismaPlanUsageReader(tx),
            projects: new PrismaProjectRepository(tx),
            boards: new PrismaBoardRepository(tx),
            columns: new PrismaColumnRepository(tx),
            cards: new PrismaCardRepository(tx),
            cardEvents: new PrismaCardEventRepository(tx),
          }),
        { maxWait: TRANSACTION_MAX_WAIT_MS, timeout: TRANSACTION_TIMEOUT_MS },
      );
    } catch (error) {
      throw translatePrismaError(error);
    }
  }
}
