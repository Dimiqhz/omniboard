import type { Redis } from 'ioredis';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PASSWORD_HASHER,
  type PasswordHasher,
} from '../../src/application/auth/password-hasher.port.js';
import { RATE_LIMITER, type RateLimiter } from '../../src/application/auth/rate-limiter.port.js';
import { Argon2PasswordHasher } from '../../src/infrastructure/auth/argon2-password-hasher.js';
import { REDIS_CLIENT } from '../../src/infrastructure/redis/redis-client.token.js';
import {
  TEST_PASSWORD,
  pageMessage,
  postLoginForm,
  postRegisterForm,
  refreshCookieLine,
  registerFields,
  uniqueEmail,
} from './support/auth-requests.js';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';

const LOGIN_LIMIT_PER_IP = 3;
const LOGIN_LIMIT_PER_EMAIL = 2;
const LOGIN_LIMIT_WINDOW_SECONDS = 60;
const HEALTH_LIMIT_PER_MINUTE = 3;
const RATE_LIMITED_MESSAGE = 'Слишком много попыток, повторите позже';

const LOW_LIMITS = {
  TRUST_PROXY: '1',
  LOGIN_LIMIT_PER_IP: String(LOGIN_LIMIT_PER_IP),
  LOGIN_LIMIT_PER_EMAIL: String(LOGIN_LIMIT_PER_EMAIL),
  LOGIN_LIMIT_WINDOW_SECONDS: String(LOGIN_LIMIT_WINDOW_SECONDS),
  HEALTH_LIMIT_PER_MINUTE: String(HEALTH_LIMIT_PER_MINUTE),
} as const;

const address = (octet: number): string => `203.0.113.${String(octet)}`;
const otherAddress = (octet: number): string => `198.51.100.${String(octet)}`;

/** Wraps the real hasher and counts verifications; a refused attempt must not cost one. */
class CountingHasher implements PasswordHasher {
  verifyCalls = 0;
  private readonly real = new Argon2PasswordHasher();

  hash(password: string): Promise<string> {
    return this.real.hash(password);
  }

  verify(storedHash: string, password: string): Promise<boolean> {
    this.verifyCalls += 1;
    return this.real.verify(storedHash, password);
  }
}

class UnavailableRateLimiter implements RateLimiter {
  consume(): Promise<never> {
    return Promise.reject(new Error('connect ECONNREFUSED redis://:secret@10.0.0.5:6379'));
  }
}

async function forgetAddresses(redis: Redis, addresses: readonly string[]): Promise<void> {
  for (const client of addresses) {
    const keys = await redis.keys(`ratelimit:*:${client}`);
    if (keys.length > 0) await redis.del(...keys);
  }
}

describe('rate limits (e2e)', () => {
  const hasher = new CountingHasher();
  let limited: ApiTestApp;
  let direct: ApiTestApp;
  let unavailable: ApiTestApp;
  let redis: Redis;

  beforeAll(async () => {
    limited = await createApiTestApp({
      env: LOW_LIMITS,
      overrides: (builder) => builder.overrideProvider(PASSWORD_HASHER).useValue(hasher),
    });
    direct = await createApiTestApp({
      env: { ...LOW_LIMITS, TRUST_PROXY: '0', HEALTH_LIMIT_PER_MINUTE: '100000' },
    });
    unavailable = await createApiTestApp({
      overrides: (builder) =>
        builder.overrideProvider(RATE_LIMITER).useValue(new UnavailableRateLimiter()),
    });
    redis = limited.app.get<Redis>(REDIS_CLIENT);
  });

  afterAll(async () => {
    await limited.app.close();
    await direct.app.close();
    await unavailable.app.close();
  });

  async function registerFrom(client: string) {
    const fields = registerFields();
    const response = await postRegisterForm(limited.server, fields, { forwardedFor: client });
    expect(response.status).toBe(303);
    return fields;
  }

  describe('C1: sign-in attempts', () => {
    it('refuses the attempt over LOGIN_LIMIT_PER_EMAIL from fresh addresses, without a password check, and journals it', async () => {
      const startedAt = new Date();
      const clients = [address(11), address(12), address(13), address(14)];
      await forgetAddresses(redis, clients);
      const fields = await registerFrom(clients[0] ?? '');
      const wrong = { ...fields, password: 'not the password' };
      for (const client of clients.slice(0, LOGIN_LIMIT_PER_EMAIL)) {
        const response = await postLoginForm(limited.server, wrong, { forwardedFor: client });
        expect(response.status).toBe(401);
      }
      const checksBefore = hasher.verifyCalls;

      const refused = await postLoginForm(limited.server, wrong, {
        forwardedFor: clients[2] ?? '',
      });
      const refusedWithRightPassword = await postLoginForm(limited.server, fields, {
        forwardedFor: clients[3] ?? '',
      });

      expect(refused.status).toBe(429);
      expect(pageMessage(refused.text)).toBe(RATE_LIMITED_MESSAGE);
      expect(refusedWithRightPassword.status).toBe(429);
      expect(refreshCookieLine(refusedWithRightPassword)).toBeUndefined();
      expect(hasher.verifyCalls).toBe(checksBefore);
      const journal = await limited.prisma.loginEvent.findMany({
        where: {
          ip: { in: [clients[2] ?? '', clients[3] ?? ''] },
          outcome: 'rate_limited',
          occurredAt: { gte: startedAt },
        },
      });
      expect(journal).toHaveLength(2);
    });

    it('refuses the attempt over LOGIN_LIMIT_PER_IP from one address with other emails, with Retry-After', async () => {
      const client = address(21);
      await forgetAddresses(redis, [client]);
      for (let attempt = 0; attempt < LOGIN_LIMIT_PER_IP; attempt += 1) {
        const response = await postLoginForm(
          limited.server,
          { email: uniqueEmail(), password: TEST_PASSWORD },
          { forwardedFor: client },
        );
        expect(response.status).toBe(401);
      }
      const checksBefore = hasher.verifyCalls;

      const refused = await postLoginForm(
        limited.server,
        { email: uniqueEmail(), password: TEST_PASSWORD },
        { forwardedFor: client },
      );

      expect(refused.status).toBe(429);
      const retryAfter = Number(refused.headers['retry-after']);
      expect(Number.isInteger(retryAfter)).toBe(true);
      expect(retryAfter).toBeGreaterThanOrEqual(1);
      expect(retryAfter).toBeLessThanOrEqual(LOGIN_LIMIT_WINDOW_SECONDS);
      expect(hasher.verifyCalls).toBe(checksBefore);
    });

    it('keeps the limit per address: another address is not affected by an exhausted one', async () => {
      const exhausted = address(31);
      const fresh = address(32);
      await forgetAddresses(redis, [exhausted, fresh]);
      for (let attempt = 0; attempt <= LOGIN_LIMIT_PER_IP; attempt += 1) {
        await postLoginForm(
          limited.server,
          { email: uniqueEmail(), password: TEST_PASSWORD },
          { forwardedFor: exhausted },
        );
      }

      const response = await postLoginForm(
        limited.server,
        { email: uniqueEmail(), password: TEST_PASSWORD },
        { forwardedFor: fresh },
      );

      expect(response.status).toBe(401);
    });
  });

  describe('registration', () => {
    it('refuses the registration over the per-address limit and creates no account for it', async () => {
      const client = address(41);
      await forgetAddresses(redis, [client]);
      for (let attempt = 0; attempt < LOGIN_LIMIT_PER_IP; attempt += 1) {
        await registerFrom(client);
      }
      const refusedFields = registerFields();

      const refused = await postRegisterForm(limited.server, refusedFields, {
        forwardedFor: client,
      });

      expect(refused.status).toBe(429);
      expect(refused.headers['retry-after']).toBeDefined();
      expect(pageMessage(refused.text)).toBe(RATE_LIMITED_MESSAGE);
      expect(await limited.prisma.user.count({ where: { email: refusedFields.email } })).toBe(0);
    });
  });

  describe('C10: /health', () => {
    it('answers 429 with Retry-After over HEALTH_LIMIT_PER_MINUTE and keeps other addresses served', async () => {
      const client = address(51);
      const other = address(52);
      await forgetAddresses(redis, [client, other]);
      for (let attempt = 0; attempt < HEALTH_LIMIT_PER_MINUTE; attempt += 1) {
        const response = await request(limited.server)
          .get('/health')
          .set('X-Forwarded-For', client);
        expect(response.status).toBe(200);
      }

      const refused = await request(limited.server).get('/health').set('X-Forwarded-For', client);
      const served = await request(limited.server).get('/health').set('X-Forwarded-For', other);

      expect(refused.status).toBe(429);
      expect(refused.body).toMatchObject({ error: { code: 'RATE_LIMITED' } });
      expect(Number(refused.headers['retry-after'])).toBeGreaterThanOrEqual(1);
      expect(served.status).toBe(200);
    });
  });

  describe('C9: X-Forwarded-For', () => {
    it('is ignored without TRUST_PROXY: the limiter key is the socket address, never the header', async () => {
      const forged = otherAddress(77);
      await forgetAddresses(redis, [forged]);
      const socketKeys = async () => {
        const keys = await redis.keys('ratelimit:health:ip:*127.0.0.1');
        const counts = await Promise.all(keys.map((key) => redis.get(key)));
        return counts.reduce((sum, count) => sum + Number(count ?? 0), 0);
      };
      const before = await socketKeys();

      const response = await request(direct.server).get('/health').set('X-Forwarded-For', forged);

      expect(response.status).toBe(200);
      expect(await redis.keys(`ratelimit:*:${forged}`)).toEqual([]);
      expect(await socketKeys()).toBeGreaterThan(before);
    });

    it('is honoured with TRUST_PROXY=1: the limiter key is the forwarded address', async () => {
      const forwarded = otherAddress(78);
      await forgetAddresses(redis, [forwarded]);

      await request(limited.server).get('/health').set('X-Forwarded-For', forwarded);

      expect(await redis.keys(`ratelimit:health:ip:${forwarded}`)).toHaveLength(1);
    });
  });

  describe('C10: a limiter that is down', () => {
    it('fails closed for sign-in and registration with 503 and no cookie', async () => {
      const login = await postLoginForm(unavailable.server, registerFields());
      const register = await postRegisterForm(unavailable.server, registerFields());

      for (const response of [login, register]) {
        expect(response.status).toBe(503);
        expect(refreshCookieLine(response)).toBeUndefined();
        expect(response.text).not.toContain('secret');
        expect(response.text).not.toContain('ECONNREFUSED');
      }
    });

    it('fails open for /health: the probe still reports the real state of the dependencies', async () => {
      const response = await request(unavailable.server).get('/health');

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ status: 'ok' });
    });
  });
});
