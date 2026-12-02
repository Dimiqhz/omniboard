import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthorizeAction } from '../../application/authorization/authorize-action.js';
import { AuthInfrastructureModule } from '../../infrastructure/auth/auth-infrastructure.module.js';
import { ConfigModule } from '../../infrastructure/config/config.module.js';
import { PrismaModule } from '../../infrastructure/prisma/prisma.module.js';
import { AccessTokenGuard } from './access-token.guard.js';
import { AnalyticsController } from './analytics.controller.js';
import { AuthController } from './auth.controller.js';
import { BillingController } from './billing.controller.js';
import { BoardsController } from './boards.controller.js';
import { CiController } from './ci.controller.js';
import { CiWebhooksController } from './ci-webhooks.controller.js';
import { CanvasesController } from './canvases.controller.js';
import { CardsController } from './cards.controller.js';
import { ChatController } from './chat.controller.js';
import { ColumnsController } from './columns.controller.js';
import { HealthController } from './health.controller.js';
import { InvitationsController } from './invitations.controller.js';
import { MembersController } from './members.controller.js';
import { PermissionGuard } from './permission.guard.js';
import { ProjectsController } from './projects.controller.js';
import { RateLimitGuard } from './rate-limit.guard.js';
import { RolesController } from './roles.controller.js';

@Module({
  imports: [ConfigModule, AuthInfrastructureModule, PrismaModule],
  controllers: [
    HealthController,
    AuthController,
    BoardsController,
    ColumnsController,
    CardsController,
    ProjectsController,
    ChatController,
    MembersController,
    RolesController,
    InvitationsController,
    BillingController,
    AnalyticsController,
    CiController,
    CiWebhooksController,
    CanvasesController,
  ],
  providers: [
    RateLimitGuard,
    AuthorizeAction,
    { provide: APP_GUARD, useClass: AccessTokenGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
  ],
})
export class HttpModule {}
