import { Inject, Module, type OnModuleDestroy } from '@nestjs/common';
import { LOGIN_JOURNAL } from '../../application/auth/login-journal.port.js';
import { USER_ACCOUNT_REPOSITORY } from '../../application/auth/user-account-repository.port.js';
import { RESOURCE_SCOPE_RESOLVER } from '../../application/authorization/resource-scope-resolver.port.js';
import { CHAT_DIRECTORY } from '../../application/chat/chat-directory.port.js';
import { CHAT_STORE } from '../../application/chat/chat-store.port.js';
import { CARD_FLOW_SOURCE } from '../../application/analytics/card-flow-source.port.js';
import { BILLING_DIRECTORY } from '../../application/billing/billing-directory.port.js';
import { CARD_KEY_LOOKUP } from '../../application/ci/card-key-lookup.port.js';
import { CI_CONNECTION_REPOSITORY } from '../../application/ci/ci-connection-repository.port.js';
import { BILLING_UNIT_OF_WORK } from '../../application/billing/billing-unit-of-work.port.js';
import { BOARD_READ_MODEL } from '../../application/board-read-model.port.js';
import { ASSIGNEE_MEMBERSHIP } from '../../application/cards/assignee-membership.port.js';
import { CANVAS_READ_MODEL } from '../../application/canvas-read-model.port.js';
import { CANVAS_UNIT_OF_WORK } from '../../application/canvas-unit-of-work.port.js';
import { QueuedCanvasUnitOfWork } from '../../application/canvases/queued-canvas-unit-of-work.js';
import { KANBAN_UNIT_OF_WORK } from '../../application/kanban-unit-of-work.port.js';
import { PROJECT_READ_MODEL } from '../../application/projects/project-read-model.port.js';
import { INVITATION_DIRECTORY } from '../../application/invitations/invitation-directory.port.js';
import { ACCESS_UNIT_OF_WORK } from '../../application/members/access-unit-of-work.port.js';
import { MEMBER_DIRECTORY } from '../../application/members/member-directory.port.js';
import { ROLE_DIRECTORY } from '../../application/roles/role-directory.port.js';
import { PostgresModule } from '../postgres/postgres.module.js';
import type { BoardCacheClient } from '../redis/board-cache-client.js';
import { CachedBoardReadModel } from '../redis/cached-board-read-model.js';
import { REDIS_CLIENT } from '../redis/redis-client.token.js';
import { RedisModule } from '../redis/redis.module.js';
import { PrismaClient } from './generated/client.js';
import { PrismaChatDirectory } from './prisma-chat-directory.js';
import { PrismaChatStore } from './prisma-chat-store.js';
import { PrismaAssigneeMembership } from './prisma-assignee-membership.js';
import { PrismaAccessUnitOfWork } from './prisma-access-unit-of-work.js';
import { PrismaCardKeyLookup } from './prisma-card-key-lookup.js';
import { PrismaCiConnectionRepository } from './prisma-ci-connection-repository.js';
import { PrismaCardFlowSource } from './prisma-card-flow-source.js';
import { PrismaBillingDirectory } from './prisma-billing-directory.js';
import { PrismaBillingUnitOfWork } from './prisma-billing-unit-of-work.js';
import { PrismaBoardReadModel } from './prisma-board-read-model.js';
import { PrismaCanvasReadModel } from './prisma-canvas-read-model.js';
import { PrismaCanvasUnitOfWork } from './prisma-canvas-unit-of-work.js';
import { PRISMA_CLIENT, prismaClientProvider } from './prisma-client.provider.js';
import { PrismaInvitationDirectory } from './prisma-invitation-directory.js';
import { PrismaKanbanUnitOfWork } from './prisma-kanban-unit-of-work.js';
import { PrismaLoginJournal } from './prisma-login-journal.js';
import { PrismaProjectReadModel } from './prisma-project-read-model.js';
import { PrismaMemberDirectory } from './prisma-member-directory.js';
import { PrismaResourceScopeResolver } from './prisma-resource-scope-resolver.js';
import { PrismaRoleDirectory } from './prisma-role-directory.js';
import { PrismaUserAccountRepository } from './prisma-user-account-repository.js';

@Module({
  imports: [PostgresModule, RedisModule],
  providers: [
    prismaClientProvider,
    { provide: KANBAN_UNIT_OF_WORK, useClass: PrismaKanbanUnitOfWork },
    { provide: ACCESS_UNIT_OF_WORK, useClass: PrismaAccessUnitOfWork },
    { provide: BILLING_UNIT_OF_WORK, useClass: PrismaBillingUnitOfWork },
    { provide: BILLING_DIRECTORY, useClass: PrismaBillingDirectory },
    { provide: CARD_FLOW_SOURCE, useClass: PrismaCardFlowSource },
    { provide: CI_CONNECTION_REPOSITORY, useClass: PrismaCiConnectionRepository },
    { provide: CARD_KEY_LOOKUP, useClass: PrismaCardKeyLookup },
    { provide: MEMBER_DIRECTORY, useClass: PrismaMemberDirectory },
    { provide: ROLE_DIRECTORY, useClass: PrismaRoleDirectory },
    { provide: INVITATION_DIRECTORY, useClass: PrismaInvitationDirectory },
    PrismaBoardReadModel,
    { provide: PROJECT_READ_MODEL, useClass: PrismaProjectReadModel },
    { provide: ASSIGNEE_MEMBERSHIP, useClass: PrismaAssigneeMembership },
    {
      provide: CANVAS_UNIT_OF_WORK,
      inject: [PRISMA_CLIENT],
      useFactory: (client: PrismaClient) =>
        new QueuedCanvasUnitOfWork(new PrismaCanvasUnitOfWork(client)),
    },
    { provide: CANVAS_READ_MODEL, useClass: PrismaCanvasReadModel },
    { provide: USER_ACCOUNT_REPOSITORY, useClass: PrismaUserAccountRepository },
    { provide: RESOURCE_SCOPE_RESOLVER, useClass: PrismaResourceScopeResolver },
    { provide: LOGIN_JOURNAL, useClass: PrismaLoginJournal },
    { provide: CHAT_STORE, useClass: PrismaChatStore },
    { provide: CHAT_DIRECTORY, useClass: PrismaChatDirectory },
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
    ACCESS_UNIT_OF_WORK,
    BILLING_UNIT_OF_WORK,
    BILLING_DIRECTORY,
    CARD_FLOW_SOURCE,
    CI_CONNECTION_REPOSITORY,
    CARD_KEY_LOOKUP,
    MEMBER_DIRECTORY,
    ROLE_DIRECTORY,
    INVITATION_DIRECTORY,
    CANVAS_UNIT_OF_WORK,
    BOARD_READ_MODEL,
    PROJECT_READ_MODEL,
    ASSIGNEE_MEMBERSHIP,
    CANVAS_READ_MODEL,
    USER_ACCOUNT_REPOSITORY,
    RESOURCE_SCOPE_RESOLVER,
    LOGIN_JOURNAL,
    CHAT_STORE,
    CHAT_DIRECTORY,
  ],
})
export class PrismaModule implements OnModuleDestroy {
  constructor(@Inject(PRISMA_CLIENT) private readonly client: PrismaClient) {}

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}
