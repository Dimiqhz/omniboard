import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LOGIN_EVENTS_PURGE_INTERVAL_MS,
  LOGIN_EVENTS_RETENTION_DAYS,
  PrismaLoginJournal,
  type LoginEventClient,
} from './prisma-login-journal.js';

const NOW = new Date('2026-11-27T12:00:00.000Z');
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

function fakeClient() {
  const create = vi.fn<LoginEventClient['loginEvent']['create']>(() => Promise.resolve({}));
  const deleteMany = vi.fn<LoginEventClient['loginEvent']['deleteMany']>(() =>
    Promise.resolve({ count: 3 }),
  );
  const client: LoginEventClient = { loginEvent: { create, deleteMany } };
  return { client, create, deleteMany };
}

describe('PrismaLoginJournal', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('stores exactly the fields of the entry: no email, no password', async () => {
    const { client, create } = fakeClient();
    const entry = {
      userId: '0e6b3a91-4d27-4c58-9f10-8a5c2d7e3b46',
      outcome: 'invalid_credentials',
      ip: '203.0.113.7',
      userAgent: 'curl/8.5',
      occurredAt: NOW,
    } as const;

    await new PrismaLoginJournal(client).record(entry);

    expect(create).toHaveBeenCalledWith({ data: entry });
  });

  it('lets a failed insert reach the caller', async () => {
    const { client, create } = fakeClient();
    create.mockRejectedValueOnce(new Error('connection lost'));

    await expect(
      new PrismaLoginJournal(client).record({
        userId: null,
        outcome: 'rate_limited',
        ip: '203.0.113.7',
        userAgent: '',
        occurredAt: NOW,
      }),
    ).rejects.toThrow('connection lost');
  });

  it('purges rows older than the retention, by occurred_at', async () => {
    const { client, deleteMany } = fakeClient();

    const purged = await new PrismaLoginJournal(client).purgeExpired();

    expect(purged).toBe(3);
    expect(deleteMany).toHaveBeenCalledWith({
      where: {
        occurredAt: {
          lt: new Date(NOW.getTime() - LOGIN_EVENTS_RETENTION_DAYS * MILLISECONDS_PER_DAY),
        },
      },
    });
  });

  it('keeps 90 days of history', () => {
    expect(LOGIN_EVENTS_RETENTION_DAYS).toBe(90);
  });

  it('purges at start and then every hour, until the module is destroyed', async () => {
    const { client, deleteMany } = fakeClient();
    const journal = new PrismaLoginJournal(client);

    journal.onModuleInit();
    expect(deleteMany).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(LOGIN_EVENTS_PURGE_INTERVAL_MS * 2);
    expect(deleteMany).toHaveBeenCalledTimes(3);

    journal.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(LOGIN_EVENTS_PURGE_INTERVAL_MS * 3);
    expect(deleteMany).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not keep the process alive: the timer is unref-ed', () => {
    const { client } = fakeClient();
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
    const journal = new PrismaLoginJournal(client);

    journal.onModuleInit();
    const timer = setIntervalSpy.mock.results[0]?.value as NodeJS.Timeout | undefined;
    journal.onModuleDestroy();

    expect(timer?.hasRef()).toBe(false);
  });

  it('swallows a purge failure, so a tick never becomes an unhandled rejection', async () => {
    const { client, deleteMany } = fakeClient();
    deleteMany.mockRejectedValueOnce(new Error('db down'));
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const journal = new PrismaLoginJournal(client);

    await expect(journal.purgeExpired()).resolves.toBe(0);
    expect(warn).toHaveBeenCalledWith({ event: 'login_events_purge_failed', errorClass: 'Error' });
    await expect(journal.purgeExpired()).resolves.toBe(3);
  });

  it('is safe to destroy without ever having started', () => {
    const { client } = fakeClient();
    const journal = new PrismaLoginJournal(client);

    expect(() => {
      journal.onModuleDestroy();
    }).not.toThrow();
  });
});
