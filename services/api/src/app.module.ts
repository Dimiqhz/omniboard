import { randomUUID } from 'node:crypto';
import { type MiddlewareConsumer, Module, type NestModule, RequestMethod } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import helmet from 'helmet';
import { AuthorizeAction } from './application/authorization/authorize-action.js';
import { CreateChannelHandler } from './application/chat/create-channel.handler.js';
import { GetChatHistoryHandler } from './application/chat/get-chat-history.handler.js';
import { ListDirectChannelsHandler } from './application/chat/list-direct-channels.handler.js';
import { ListProjectChannelsHandler } from './application/chat/list-project-channels.handler.js';
import { MarkChannelReadHandler } from './application/chat/mark-channel-read.handler.js';
import { OpenDirectChannelHandler } from './application/chat/open-direct-channel.handler.js';
import { SendChatMessageHandler } from './application/chat/send-chat-message.handler.js';
import { CreateBoardHandler } from './application/boards/create-board.handler.js';
import { DeleteBoardHandler } from './application/boards/delete-board.handler.js';
import { GetBoardHandler } from './application/boards/get-board.handler.js';
import { RenameBoardHandler } from './application/boards/rename-board.handler.js';
import { CreateCardHandler } from './application/cards/create-card.handler.js';
import { DeleteCardHandler } from './application/cards/delete-card.handler.js';
import { GetCardHandler } from './application/cards/get-card.handler.js';
import { GetCardHistoryHandler } from './application/cards/get-card-history.handler.js';
import { MoveCardHandler } from './application/cards/move-card.handler.js';
import { UpdateCardHandler } from './application/cards/update-card.handler.js';
import { ListMyProjectsHandler } from './application/projects/list-my-projects.handler.js';
import { ListProjectMembersHandler } from './application/projects/list-project-members.handler.js';
import { GetCurrentUserHandler } from './application/auth/get-current-user.handler.js';
import { LoginHandler } from './application/auth/login.handler.js';
import { LogoutAllHandler } from './application/auth/logout-all.handler.js';
import { LogoutHandler } from './application/auth/logout.handler.js';
import { RefreshSessionHandler } from './application/auth/refresh-session.handler.js';
import { RegisterUserHandler } from './application/auth/register-user.handler.js';
import { SessionIssuer } from './application/auth/session-issuer.js';
import { CLOCK, type Clock } from './application/clock.port.js';
import { CreateColumnHandler } from './application/columns/create-column.handler.js';
import { DeleteColumnHandler } from './application/columns/delete-column.handler.js';
import { UpdateColumnHandler } from './application/columns/update-column.handler.js';
import { GetHealthHandler } from './application/health/get-health.handler.js';
import { HEALTH_PROBES, type HealthProbe } from './application/health/health-probe.port.js';
import { ID_GENERATOR, type IdGenerator } from './application/id-generator.port.js';
import { AuthInfrastructureModule } from './infrastructure/auth/auth-infrastructure.module.js';
import { ConfigModule } from './infrastructure/config/config.module.js';
import { PostgresHealthProbe } from './infrastructure/postgres/postgres-health-probe.js';
import { PostgresModule } from './infrastructure/postgres/postgres.module.js';
import { PrismaModule } from './infrastructure/prisma/prisma.module.js';
import { RedisHealthProbe } from './infrastructure/redis/redis-health-probe.js';
import { RedisModule } from './infrastructure/redis/redis.module.js';
import { HttpModule } from './presentation/http/http.module.js';
import { RealtimeModule } from './presentation/realtime/realtime.module.js';

const KANBAN_HANDLERS = [
  CreateBoardHandler,
  GetBoardHandler,
  RenameBoardHandler,
  DeleteBoardHandler,
  CreateColumnHandler,
  UpdateColumnHandler,
  DeleteColumnHandler,
  CreateCardHandler,
  GetCardHandler,
  UpdateCardHandler,
  MoveCardHandler,
  DeleteCardHandler,
  GetCardHistoryHandler,
  ListMyProjectsHandler,
  ListProjectMembersHandler,
];

const CHAT_HANDLERS = [
  ListProjectChannelsHandler,
  ListDirectChannelsHandler,
  CreateChannelHandler,
  OpenDirectChannelHandler,
  GetChatHistoryHandler,
  MarkChannelReadHandler,
  SendChatMessageHandler,
];

const AUTH_HANDLERS = [
  RegisterUserHandler,
  LoginHandler,
  RefreshSessionHandler,
  LogoutHandler,
  LogoutAllHandler,
  GetCurrentUserHandler,
];

const systemClock: Clock = { now: () => new Date() };
const uuidGenerator: IdGenerator = { next: () => randomUUID() };

/** Composition root: the only place where the layers are wired together. */
@Module({
  imports: [
    CqrsModule.forRoot(),
    ConfigModule,
    PostgresModule,
    PrismaModule,
    RedisModule,
    AuthInfrastructureModule,
    HttpModule,
    RealtimeModule,
  ],
  providers: [
    GetHealthHandler,
    ...KANBAN_HANDLERS,
    ...AUTH_HANDLERS,
    ...CHAT_HANDLERS,
    SessionIssuer,
    AuthorizeAction,
    { provide: CLOCK, useValue: systemClock },
    { provide: ID_GENERATOR, useValue: uuidGenerator },
    {
      provide: HEALTH_PROBES,
      inject: [PostgresHealthProbe, RedisHealthProbe],
      useFactory: (postgres: HealthProbe, redis: HealthProbe): readonly HealthProbe[] => [
        postgres,
        redis,
      ],
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(helmet()).forRoutes({ path: '{*path}', method: RequestMethod.ALL });
  }
}
