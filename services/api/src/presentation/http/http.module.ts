import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthorizeAction } from '../../application/authorization/authorize-action.js';
import { AuthInfrastructureModule } from '../../infrastructure/auth/auth-infrastructure.module.js';
import { ConfigModule } from '../../infrastructure/config/config.module.js';
import { PrismaModule } from '../../infrastructure/prisma/prisma.module.js';
import { AccessTokenGuard } from './access-token.guard.js';
import { AuthController } from './auth.controller.js';
import { BoardsController } from './boards.controller.js';
import { CardsController } from './cards.controller.js';
import { ColumnsController } from './columns.controller.js';
import { HealthController } from './health.controller.js';
import { PermissionGuard } from './permission.guard.js';
import { RateLimitGuard } from './rate-limit.guard.js';

@Module({
  imports: [ConfigModule, AuthInfrastructureModule, PrismaModule],
  controllers: [
    HealthController,
    AuthController,
    BoardsController,
    ColumnsController,
    CardsController,
  ],
  providers: [
    RateLimitGuard,
    AuthorizeAction,
    { provide: APP_GUARD, useClass: AccessTokenGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
  ],
})
export class HttpModule {}
