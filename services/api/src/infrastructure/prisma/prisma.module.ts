import { Inject, Module, type OnModuleDestroy } from '@nestjs/common';
import { LOGIN_JOURNAL } from '../../application/auth/login-journal.port.js';
import { USER_ACCOUNT_REPOSITORY } from '../../application/auth/user-account-repository.port.js';
import { RESOURCE_SCOPE_RESOLVER } from '../../application/authorization/resource-scope-resolver.port.js';
import { BOARD_READ_MODEL } from '../../application/board-read-model.port.js';
import { KANBAN_UNIT_OF_WORK } from '../../application/kanban-unit-of-work.port.js';
import { PostgresModule } from '../postgres/postgres.module.js';
import type { BoardCacheClient } from '../redis/board-cache-client.js';
import { CachedBoardReadModel } from '../redis/cached-board-read-model.js';
import { REDIS_CLIENT } from '../redis/redis-client.token.js';
import { RedisModule } from '../redis/redis.module.js';
import { PrismaClient } from './generated/client.js';
import { PrismaBoardReadModel } from './prisma-board-read-model.js';
import { PRISMA_CLIENT, prismaClientProvider } from './prisma-client.provider.js';
import { PrismaKanbanUnitOfWork } from './prisma-kanban-unit-of-work.js';
import { PrismaLoginJournal } from './prisma-login-journal.js';
import { PrismaResourceScopeResolver } from './prisma-resource-scope-resolver.js';
import { PrismaUserAccountRepository } from './prisma-user-account-repository.js';

@Module({
  imports: [PostgresModule, RedisModule],
  providers: [
    prismaClientProvider,
    { provide: KANBAN_UNIT_OF_WORK, useClass: PrismaKanbanUnitOfWork },
    PrismaBoardReadModel,
    { provide: USER_ACCOUNT_REPOSITORY, useClass: PrismaUserAccountRepository },
    { provide: RESOURCE_SCOPE_RESOLVER, useClass: PrismaResourceScopeResolver },
    { provide: LOGIN_JOURNAL, useClass: PrismaLoginJournal },
    {
      provide: BOARD_READ_MODEL,
      inject: [REDIS_CLIENT, PrismaBoardReadModel],
      useFactory: (cache: BoardCacheClient, source: PrismaBoardReadModel) =>
        new CachedBoardReadModel(cache, source),
    },
  ],
  exports: [
    PRISMA_CLIENT,
    KANBAN_UNIT_OF_WORK,
    BOARD_READ_MODEL,
    USER_ACCOUNT_REPOSITORY,
    RESOURCE_SCOPE_RESOLVER,
    LOGIN_JOURNAL,
  ],
})
export class PrismaModule implements OnModuleDestroy {
  constructor(@Inject(PRISMA_CLIENT) private readonly client: PrismaClient) {}

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}
