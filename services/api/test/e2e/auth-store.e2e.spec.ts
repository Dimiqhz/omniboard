import { createHash, randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { LOGIN_JOURNAL, type LoginJournal } from '../../src/application/auth/login-journal.port.js';
import { RATE_LIMITER, type RateLimiter } from '../../src/application/auth/rate-limiter.port.js';
import {
  REFRESH_SESSION_STORE,
  type RefreshSessionStore,
} from '../../src/application/auth/refresh-session-store.port.js';
import {
  REFRESH_REUSE_GRACE_MS,
  REFRESH_TOKEN_TTL_SECONDS,
} from '../../src/application/auth/session-lifetimes.js';
import {
  USER_ACCOUNT_REPOSITORY,
  type UserAccountRepository,
} from '../../src/application/auth/user-account-repository.port.js';
import {
  RESOURCE_SCOPE_RESOLVER,
  type ResourceScopeResolver,
} from '../../src/application/authorization/resource-scope-resolver.port.js';
import { EmailTakenError } from '../../src/domain/errors/email-taken.error.js';
import { createNewAccount } from '../../src/domain/identity/new-account.js';
import { familyKey, userFamiliesKey } from '../../src/infrastructure/auth/refresh-session-keys.js';
import type { PrismaClient } from '../../src/infrastructure/prisma/generated/client.js';
import {
  LOGIN_EVENTS_RETENTION_DAYS,
  PrismaLoginJournal,
} from '../../src/infrastructure/prisma/prisma-login-journal.js';
import { REDIS_CLIENT } from '../../src/infrastructure/redis/redis-client.token.js';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-11-27T12:00:00.000Z');

const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

describe('Auth stores (e2e)', () => {
  let testApp: ApiTestApp;
  let redis: Redis;
  let prisma: PrismaClient;
  let store: RefreshSessionStore;
  let limiter: RateLimiter;
  let accounts: UserAccountRepository;
  let scopes: ResourceScopeResolver;
  let journal: LoginJournal;

  beforeAll(async () => {
    testApp = await createApiTestApp();
    const { app } = testApp;
    prisma = testApp.prisma;
    redis = app.get<Redis>(REDIS_CLIENT);
    store = app.get<RefreshSessionStore>(REFRESH_SESSION_STORE, { strict: false });
    limiter = app.get<RateLimiter>(RATE_LIMITER, { strict: false });
    accounts = app.get<UserAccountRepository>(USER_ACCOUNT_REPOSITORY, { strict: false });
    scopes = app.get<ResourceScopeResolver>(RESOURCE_SCOPE_RESOLVER, { strict: false });
    journal = app.get<LoginJournal>(LOGIN_JOURNAL, { strict: false });
    await vi.waitFor(() => {
      expect(redis.status).toBe('ready');
    });
  });

  afterAll(async () => {
    await testApp.app.close();
  });

  describe('RefreshSessionStore (Lua)', () => {
    async function startFamily(secret = 'secret-1') {
      const familyId = randomUUID();
      const userId = randomUUID();
      await store.start({ familyId, userId, secretHash: sha256(secret), now: NOW });
      return { familyId, userId };
    }

    it('stores only the hash and expires the family and the user set after 30 days', async () => {
      const { familyId, userId } = await startFamily();

      const fields = await redis.hgetall(familyKey(familyId));

      expect(fields).toMatchObject({ user: userId, cur: sha256('secret-1') });
      expect(JSON.stringify(fields)).not.toContain('secret-1');
      expect(await redis.ttl(familyKey(familyId))).toBeGreaterThan(REFRESH_TOKEN_TTL_SECONDS - 5);
      expect(await redis.ttl(userFamiliesKey(userId))).toBeGreaterThan(
        REFRESH_TOKEN_TTL_SECONDS - 5,
      );
      expect(await redis.sismember(userFamiliesKey(userId), familyId)).toBe(1);
    });

    it('rotates the current token: the new hash becomes current, the old one previous', async () => {
      const { familyId, userId } = await startFamily();

      const result = await store.rotate(familyId, sha256('secret-1'), sha256('secret-2'), NOW);

      expect(result).toEqual({ outcome: 'rotated', userId });
      expect(await redis.hgetall(familyKey(familyId))).toMatchObject({
        cur: sha256('secret-2'),
        prev: sha256('secret-1'),
        rotatedAt: String(NOW.getTime()),
      });
    });

    it('refreshes the TTL of the family on rotation', async () => {
      const { familyId, userId } = await startFamily();
      await redis.expire(familyKey(familyId), 100);
      await redis.expire(userFamiliesKey(userId), 100);

      await store.rotate(familyId, sha256('secret-1'), sha256('secret-2'), NOW);

      expect(await redis.ttl(familyKey(familyId))).toBeGreaterThan(REFRESH_TOKEN_TTL_SECONDS - 5);
      expect(await redis.ttl(userFamiliesKey(userId))).toBeGreaterThan(
        REFRESH_TOKEN_TTL_SECONDS - 5,
      );
    });

    it('honours the previous token inside the grace window and changes nothing', async () => {
      const { familyId, userId } = await startFamily();
      await store.rotate(familyId, sha256('secret-1'), sha256('secret-2'), NOW);
      const before = await redis.hgetall(familyKey(familyId));

      const inside = new Date(NOW.getTime() + REFRESH_REUSE_GRACE_MS);
      const result = await store.rotate(familyId, sha256('secret-1'), sha256('secret-3'), inside);

      expect(result).toEqual({ outcome: 'grace', userId });
      expect(await redis.hgetall(familyKey(familyId))).toEqual(before);
    });

    it('treats the previous token after the grace window as reuse and revokes the family', async () => {
      const { familyId, userId } = await startFamily();
      await store.rotate(familyId, sha256('secret-1'), sha256('secret-2'), NOW);

      const late = new Date(NOW.getTime() + REFRESH_REUSE_GRACE_MS + 1);
      const result = await store.rotate(familyId, sha256('secret-1'), sha256('secret-3'), late);

      expect(result).toEqual({ outcome: 'reuse' });
      expect(await redis.exists(familyKey(familyId))).toBe(0);
      expect(await redis.sismember(userFamiliesKey(userId), familyId)).toBe(0);
      await expect(
        store.rotate(familyId, sha256('secret-2'), sha256('secret-4'), late),
      ).resolves.toEqual({ outcome: 'missing' });
    });

    it('treats a token that was never issued in the family as reuse', async () => {
      const { familyId } = await startFamily();

      const result = await store.rotate(familyId, sha256('guess'), sha256('secret-2'), NOW);

      expect(result).toEqual({ outcome: 'reuse' });
      expect(await redis.exists(familyKey(familyId))).toBe(0);
    });

    it('answers missing for an unknown family', async () => {
      await expect(
        store.rotate(randomUUID(), sha256('secret-1'), sha256('secret-2'), NOW),
      ).resolves.toEqual({ outcome: 'missing' });
    });

    it('lets exactly one of many concurrent presentations of a token rotate', async () => {
      const { familyId } = await startFamily();

      const results = await Promise.all(
        Array.from({ length: 20 }, (_, index) =>
          store.rotate(familyId, sha256('secret-1'), sha256(`next-${String(index)}`), NOW),
        ),
      );

      const outcomes = results.map((result) => result.outcome);
      expect(outcomes.filter((outcome) => outcome === 'rotated')).toHaveLength(1);
      expect(outcomes.filter((outcome) => outcome === 'grace')).toHaveLength(19);
    });

    it('revokes one family and leaves the others of the user alone', async () => {
      const userId = randomUUID();
      const first = randomUUID();
      const second = randomUUID();
      for (const familyId of [first, second]) {
        await store.start({ familyId, userId, secretHash: sha256(familyId), now: NOW });
      }

      await store.revokeFamily(first);

      expect(await redis.exists(familyKey(first))).toBe(0);
      expect(await redis.exists(familyKey(second))).toBe(1);
      expect(await redis.smembers(userFamiliesKey(userId))).toEqual([second]);
    });

    it('treats revoking an unknown family as a no-op', async () => {
      await expect(store.revokeFamily(randomUUID())).resolves.toBeUndefined();
    });

    it('revokes every family of the user and nobody else’s', async () => {
      const userId = randomUUID();
      const other = await startFamily();
      const families = [randomUUID(), randomUUID(), randomUUID()];
      for (const familyId of families) {
        await store.start({ familyId, userId, secretHash: sha256(familyId), now: NOW });
      }

      await store.revokeAllForUser(userId);

      for (const familyId of families) expect(await redis.exists(familyKey(familyId))).toBe(0);
      expect(await redis.exists(userFamiliesKey(userId))).toBe(0);
      expect(await redis.exists(familyKey(other.familyId))).toBe(1);
      await expect(store.revokeAllForUser(userId)).resolves.toBeUndefined();
    });
  });

  describe('RateLimiter (Lua)', () => {
    it('allows up to the limit and then blocks with the remaining window', async () => {
      const key = `e2e:${randomUUID()}`;

      const decisions = [];
      for (let attempt = 0; attempt < 4; attempt += 1) {
        decisions.push(await limiter.consume(key, 3, 60));
      }

      expect(decisions.map((decision) => decision.isAllowed)).toEqual([true, true, true, false]);
      expect(decisions[3]?.retryAfterSeconds).toBeGreaterThanOrEqual(58);
      expect(decisions[3]?.retryAfterSeconds).toBeLessThanOrEqual(60);
    });

    it('counts keys independently', async () => {
      const first = `e2e:${randomUUID()}`;
      await limiter.consume(first, 1, 60);

      await expect(limiter.consume(`e2e:${randomUUID()}`, 1, 60)).resolves.toMatchObject({
        isAllowed: true,
      });
      await expect(limiter.consume(first, 1, 60)).resolves.toMatchObject({ isAllowed: false });
    });

    it('does not extend the window with later hits', async () => {
      const key = `e2e:${randomUUID()}`;
      await limiter.consume(key, 5, 60);
      await redis.pexpire(`ratelimit:${key}`, 30_000);

      await limiter.consume(key, 5, 60);

      expect(await redis.pttl(`ratelimit:${key}`)).toBeLessThanOrEqual(30_000);
    });

    it('opens a new window after the old one has expired', async () => {
      const key = `e2e:${randomUUID()}`;
      await limiter.consume(key, 1, 60);
      await expect(limiter.consume(key, 1, 60)).resolves.toMatchObject({ isAllowed: false });

      await redis.pexpire(`ratelimit:${key}`, 1);

      await vi.waitFor(async () => {
        await expect(limiter.consume(key, 1, 60)).resolves.toMatchObject({ isAllowed: true });
      });
    });

    it('gives an expiry back to a counter that lost it, so it cannot block forever', async () => {
      const key = `e2e:${randomUUID()}`;
      await limiter.consume(key, 1, 60);
      await redis.persist(`ratelimit:${key}`);

      await limiter.consume(key, 1, 60);

      expect(await redis.pttl(`ratelimit:${key}`)).toBeGreaterThan(0);
    });

    it('is exact under concurrency', async () => {
      const key = `e2e:${randomUUID()}`;

      const decisions = await Promise.all(
        Array.from({ length: 25 }, () => limiter.consume(key, 10, 60)),
      );

      expect(decisions.filter((decision) => decision.isAllowed)).toHaveLength(10);
    });
  });

  describe('UserAccountRepository', () => {
    function newAccount(email: string, passwordHash = '$argon2id$stub') {
      return createNewAccount({
        userId: randomUUID(),
        organizationId: randomUUID(),
        slugEntropy: randomUUID(),
        email,
        displayName: 'Анна Петрова',
        organizationName: 'Команда платформы',
        passwordHash,
        hasConsent: true,
        now: NOW,
      });
    }

    it('creates the user, the organization and the owner membership together', async () => {
      const account = newAccount(`reg-${randomUUID()}@example.test`);

      await accounts.createWithOrganization(account);

      const membership = await prisma.membership.findUniqueOrThrow({
        where: {
          organizationId_userId: {
            organizationId: account.organization.id,
            userId: account.user.id,
          },
        },
      });
      expect(membership.role).toBe('owner');
      await expect(accounts.findCredentialsByEmail(account.user.email)).resolves.toEqual({
        id: account.user.id,
        email: account.user.email,
        displayName: 'Анна Петрова',
        passwordHash: '$argon2id$stub',
      });
    });

    it('answers EmailTakenError and leaves no organization behind for a taken email', async () => {
      const email = `taken-${randomUUID()}@example.test`;
      await accounts.createWithOrganization(newAccount(email));
      const second = newAccount(email);

      await expect(accounts.createWithOrganization(second)).rejects.toBeInstanceOf(EmailTakenError);

      expect(await prisma.organization.count({ where: { id: second.organization.id } })).toBe(0);
    });

    it('finds a user without a password, with a null hash', async () => {
      const user = await prisma.user.create({
        data: { email: `seed-${randomUUID()}@example.test`, displayName: 'Иван Смирнов' },
      });

      await expect(accounts.findCredentialsByEmail(user.email)).resolves.toMatchObject({
        id: user.id,
        passwordHash: null,
      });
    });

    it('returns null for an unknown email and an unknown id', async () => {
      await expect(accounts.findCredentialsByEmail('nobody@example.test')).resolves.toBeNull();
      await expect(accounts.findById(randomUUID())).resolves.toBeNull();
    });

    it('returns the public profile by id, without the password hash', async () => {
      const account = newAccount(`by-id-${randomUUID()}@example.test`);
      await accounts.createWithOrganization(account);

      const user = await accounts.findById(account.user.id);

      expect(user).toEqual({
        id: account.user.id,
        email: account.user.email,
        displayName: 'Анна Петрова',
      });
    });
  });

  describe('ResourceScopeResolver', () => {
    async function seedOrganization() {
      const organization = await prisma.organization.create({
        data: { name: 'Организация', slug: `scope-${randomUUID()}` },
      });
      const project = await prisma.project.create({
        data: { organizationId: organization.id, key: 'SCP', name: 'Проект' },
      });
      const board = await prisma.board.create({ data: { projectId: project.id, name: 'Доска' } });
      return { organization, project, board };
    }

    async function seedMember(organizationId: string, role: 'owner' | 'admin' | 'member') {
      const user = await prisma.user.create({
        data: { email: `scope-${randomUUID()}@example.test`, displayName: 'Участник' },
      });
      await prisma.membership.create({ data: { organizationId, userId: user.id, role } });
      return user.id;
    }

    it('returns the role of a member for a project and for a board of the organization', async () => {
      const { organization, project, board } = await seedOrganization();
      const adminId = await seedMember(organization.id, 'admin');

      await expect(
        scopes.findMemberRole(adminId, { kind: 'project', id: project.id }),
      ).resolves.toBe('admin');
      await expect(scopes.findMemberRole(adminId, { kind: 'board', id: board.id })).resolves.toBe(
        'admin',
      );
    });

    it('returns null for a member of another organization', async () => {
      const { project, board } = await seedOrganization();
      const stranger = await seedOrganization();
      const strangerId = await seedMember(stranger.organization.id, 'owner');

      await expect(
        scopes.findMemberRole(strangerId, { kind: 'project', id: project.id }),
      ).resolves.toBeNull();
      await expect(
        scopes.findMemberRole(strangerId, { kind: 'board', id: board.id }),
      ).resolves.toBeNull();
    });

    it('answers a missing resource exactly like a foreign one', async () => {
      const { organization } = await seedOrganization();
      const memberId = await seedMember(organization.id, 'member');

      await expect(
        scopes.findMemberRole(memberId, { kind: 'board', id: randomUUID() }),
      ).resolves.toBeNull();
      await expect(
        scopes.findMemberRole(memberId, { kind: 'project', id: randomUUID() }),
      ).resolves.toBeNull();
    });

    it('answers an archived board as absent, even to a member', async () => {
      const { organization, board } = await seedOrganization();
      const ownerId = await seedMember(organization.id, 'owner');
      await prisma.board.update({ where: { id: board.id }, data: { archivedAt: NOW } });

      await expect(
        scopes.findMemberRole(ownerId, { kind: 'board', id: board.id }),
      ).resolves.toBeNull();
    });
  });

  describe('LoginJournal', () => {
    it('records an attempt without the email or the password', async () => {
      const user = await prisma.user.create({
        data: { email: `journal-${randomUUID()}@example.test`, displayName: 'Мария' },
      });

      await journal.record({
        userId: user.id,
        outcome: 'success',
        ip: '203.0.113.7',
        userAgent: 'Mozilla/5.0',
        occurredAt: NOW,
      });

      const rows = await prisma.loginEvent.findMany({ where: { userId: user.id } });
      expect(rows).toEqual([
        {
          id: expect.any(String) as string,
          userId: user.id,
          outcome: 'success',
          ip: '203.0.113.7',
          userAgent: 'Mozilla/5.0',
          occurredAt: NOW,
        },
      ]);
    });

    it('records an attempt at an unknown account with a null user', async () => {
      const ip = `198.51.100.${String(Math.floor(Math.random() * 200) + 1)}`;
      await journal.record({
        userId: null,
        outcome: 'invalid_credentials',
        ip,
        userAgent: 'curl/8',
        occurredAt: NOW,
      });

      const row = await prisma.loginEvent.findFirst({ where: { ip, userAgent: 'curl/8' } });
      expect(row).toMatchObject({ userId: null, outcome: 'invalid_credentials' });
    });

    it('purges only the rows older than 90 days', async () => {
      const marker = `purge-${randomUUID()}`;
      const base = { outcome: 'invalid_credentials', ip: '192.0.2.1', userAgent: marker } as const;
      const day = (days: number) => new Date(Date.now() - days * MILLISECONDS_PER_DAY);
      await prisma.loginEvent.createMany({
        data: [
          { ...base, occurredAt: day(LOGIN_EVENTS_RETENTION_DAYS + 1) },
          { ...base, occurredAt: day(LOGIN_EVENTS_RETENTION_DAYS - 1) },
          { ...base, occurredAt: day(0) },
        ],
      });

      await new PrismaLoginJournal(prisma).purgeExpired();

      expect(await prisma.loginEvent.count({ where: { userAgent: marker } })).toBe(2);
    });

    it('keeps the journal rows and nulls the user when the account is deleted', async () => {
      const user = await prisma.user.create({
        data: { email: `gone-${randomUUID()}@example.test`, displayName: 'Пётр' },
      });
      const marker = `gone-${randomUUID()}`;
      await journal.record({
        userId: user.id,
        outcome: 'success',
        ip: '192.0.2.2',
        userAgent: marker,
        occurredAt: NOW,
      });

      await prisma.user.delete({ where: { id: user.id } });

      const row = await prisma.loginEvent.findFirst({ where: { userAgent: marker } });
      expect(row).toMatchObject({ userId: null });
    });
  });
});
