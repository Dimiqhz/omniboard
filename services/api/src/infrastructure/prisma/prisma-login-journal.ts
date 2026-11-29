import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { LoginJournal, LoginJournalEntry } from '../../application/auth/login-journal.port.js';
import { PRISMA_CLIENT } from './prisma-client.provider.js';

/** The part of the Prisma client the login journal uses. */
export interface LoginEventClient {
  readonly loginEvent: {
    create(args: { data: LoginJournalEntry }): Promise<unknown>;
    deleteMany(args: { where: { occurredAt: { lt: Date } } }): Promise<{ count: number }>;
  };
}

export const LOGIN_EVENTS_RETENTION_DAYS = 90;
export const LOGIN_EVENTS_PURGE_INTERVAL_MS = 60 * 60 * 1000;
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

@Injectable()
export class PrismaLoginJournal implements LoginJournal, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaLoginJournal.name);
  private purgeTimer: NodeJS.Timeout | undefined;

  constructor(@Inject(PRISMA_CLIENT) private readonly client: LoginEventClient) {}

  async record(entry: LoginJournalEntry): Promise<void> {
    await this.client.loginEvent.create({
      data: {
        userId: entry.userId,
        outcome: entry.outcome,
        ip: entry.ip,
        userAgent: entry.userAgent,
        occurredAt: entry.occurredAt,
      },
    });
  }

  onModuleInit(): void {
    void this.purgeExpired();
    this.purgeTimer = setInterval(() => void this.purgeExpired(), LOGIN_EVENTS_PURGE_INTERVAL_MS);
    this.purgeTimer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.purgeTimer);
    this.purgeTimer = undefined;
  }

  /**
   * Deletes rows older than the retention period; safe to run concurrently on every API instance. A
   * failure is logged and retried at the next tick, never left as an unhandled rejection.
   */
  async purgeExpired(): Promise<number> {
    const cutoff = new Date(Date.now() - LOGIN_EVENTS_RETENTION_DAYS * MILLISECONDS_PER_DAY);
    try {
      const { count } = await this.client.loginEvent.deleteMany({
        where: { occurredAt: { lt: cutoff } },
      });
      return count;
    } catch (error) {
      this.logger.warn({
        event: 'login_events_purge_failed',
        errorClass: error instanceof Error ? error.constructor.name : typeof error,
      });
      return 0;
    }
  }
}
