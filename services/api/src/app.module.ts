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
import { GetFlowAnalyticsHandler } from './application/analytics/get-flow-analytics.handler.js';
import { ChangePlanHandler } from './application/billing/change-plan.handler.js';
import { GetBillingHandler } from './application/billing/get-billing.handler.js';
import { ListInvoicesHandler } from './application/billing/list-invoices.handler.js';
import { QuotePlanChangeHandler } from './application/billing/quote-plan-change.handler.js';
import { DeleteCiConnectionHandler } from './application/ci/delete-ci-connection.handler.js';
import { GetCiConnectionHandler } from './application/ci/get-ci-connection.handler.js';
import { InvalidateCiRunsHandler } from './application/ci/invalidate-ci-runs.handler.js';
import { ListPipelinesHandler } from './application/ci/list-pipelines.handler.js';
import { PutCiConnectionHandler } from './application/ci/put-ci-connection.handler.js';
import { ApplyCanvasOperationHandler } from './application/canvases/apply-canvas-operation.handler.js';
import { CreateCanvasHandler } from './application/canvases/create-canvas.handler.js';
import { GetCanvasHandler } from './application/canvases/get-canvas.handler.js';
import { ListCanvasVersionsHandler } from './application/canvases/list-canvas-versions.handler.js';
import { ListCanvasesHandler } from './application/canvases/list-canvases.handler.js';
import { RestoreCanvasVersionHandler } from './application/canvases/restore-canvas-version.handler.js';
import { SaveCanvasVersionHandler } from './application/canvases/save-canvas-version.handler.js';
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
import { CreateProjectHandler } from './application/projects/create-project.handler.js';
import { ListMyProjectsHandler } from './application/projects/list-my-projects.handler.js';
import { ListProjectMembersHandler } from './application/projects/list-project-members.handler.js';
import { GetCurrentUserHandler } from './application/auth/get-current-user.handler.js';
import { GetCurrentUserProfileHandler } from './application/auth/get-current-user-profile.handler.js';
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
import { AcceptInvitationHandler } from './application/invitations/accept-invitation.handler.js';
import { CreateInvitationHandler } from './application/invitations/create-invitation.handler.js';
import { ListInvitationsHandler } from './application/invitations/list-invitations.handler.js';
import { RevokeInvitationHandler } from './application/invitations/revoke-invitation.handler.js';
import { ChangeMemberRoleHandler } from './application/members/change-member-role.handler.js';
import { ListMembersHandler } from './application/members/list-members.handler.js';
import { RemoveMemberHandler } from './application/members/remove-member.handler.js';
import { CheckRoleNameAvailableHandler } from './application/roles/check-role-name-available.handler.js';
import { CreateRoleHandler } from './application/roles/create-role.handler.js';
import { DeleteRoleHandler } from './application/roles/delete-role.handler.js';
import { ListRolesHandler } from './application/roles/list-roles.handler.js';
import { UpdateRoleHandler } from './application/roles/update-role.handler.js';
import { GetHealthHandler } from './application/health/get-health.handler.js';
import { HEALTH_PROBES, type HealthProbe } from './application/health/health-probe.port.js';
import { ID_GENERATOR, type IdGenerator } from './application/id-generator.port.js';
import { AuthInfrastructureModule } from './infrastructure/auth/auth-infrastructure.module.js';
import { CiInfrastructureModule } from './infrastructure/ci/ci-infrastructure.module.js';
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
  CreateProjectHandler,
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

const CANVAS_HANDLERS = [
  CreateCanvasHandler,
  ListCanvasesHandler,
  GetCanvasHandler,
  ApplyCanvasOperationHandler,
  SaveCanvasVersionHandler,
  ListCanvasVersionsHandler,
  RestoreCanvasVersionHandler,
];

const AUTH_HANDLERS = [
  RegisterUserHandler,
  LoginHandler,
  RefreshSessionHandler,
  LogoutHandler,
  LogoutAllHandler,
  GetCurrentUserHandler,
  GetCurrentUserProfileHandler,
];

const ACCESS_HANDLERS = [
  ListMembersHandler,
  ChangeMemberRoleHandler,
  RemoveMemberHandler,
  ListRolesHandler,
  CheckRoleNameAvailableHandler,
  CreateRoleHandler,
  UpdateRoleHandler,
  DeleteRoleHandler,
  ListInvitationsHandler,
  CreateInvitationHandler,
  RevokeInvitationHandler,
  AcceptInvitationHandler,
];

const BILLING_HANDLERS = [
  GetBillingHandler,
  QuotePlanChangeHandler,
  ChangePlanHandler,
  ListInvoicesHandler,
];

const ANALYTICS_HANDLERS = [GetFlowAnalyticsHandler];

const CI_HANDLERS = [
  GetCiConnectionHandler,
  PutCiConnectionHandler,
  DeleteCiConnectionHandler,
  ListPipelinesHandler,
  InvalidateCiRunsHandler,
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
    CiInfrastructureModule,
    AuthInfrastructureModule,
    HttpModule,
    RealtimeModule,
  ],
  providers: [
    GetHealthHandler,
    ...KANBAN_HANDLERS,
    ...CANVAS_HANDLERS,
    ...AUTH_HANDLERS,
    ...CHAT_HANDLERS,
    ...ACCESS_HANDLERS,
    ...BILLING_HANDLERS,
    ...ANALYTICS_HANDLERS,
    ...CI_HANDLERS,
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
