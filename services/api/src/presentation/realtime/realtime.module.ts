import { Module } from '@nestjs/common';
import { AuthorizeAction } from '../../application/authorization/authorize-action.js';
import { CLOCK, type Clock } from '../../application/clock.port.js';
import { AuthInfrastructureModule } from '../../infrastructure/auth/auth-infrastructure.module.js';
import { PrismaModule } from '../../infrastructure/prisma/prisma.module.js';
import {
  DEFAULT_SUBSCRIPTION_RECHECK_INTERVAL_MS,
  SUBSCRIPTION_RECHECK_INTERVAL_MS,
} from './realtime-limits.js';
import { ChatEventBroadcaster } from './chat-event-broadcaster.js';
import { ChatIntents } from './chat-intents.js';
import { MemberAccessRevoker } from './member-access-revoker.js';
import { RealtimeEventBroadcaster } from './realtime-event-broadcaster.js';
import { RealtimeGateway } from './realtime.gateway.js';

const systemClock: Clock = { now: () => new Date() };

@Module({
  imports: [AuthInfrastructureModule, PrismaModule],
  providers: [
    RealtimeGateway,
    RealtimeEventBroadcaster,
    ChatEventBroadcaster,
    ChatIntents,
    MemberAccessRevoker,
    AuthorizeAction,
    { provide: CLOCK, useValue: systemClock },
    {
      provide: SUBSCRIPTION_RECHECK_INTERVAL_MS,
      useValue: DEFAULT_SUBSCRIPTION_RECHECK_INTERVAL_MS,
    },
  ],
})
export class RealtimeModule {}
