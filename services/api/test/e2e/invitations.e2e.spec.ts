import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import {
  acceptedInvitationSchema,
  createdInvitationSchema,
  invitationListSchema,
} from '@omniboard/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CLOCK, type Clock } from '../../src/application/clock.port.js';
import { INVITATION_TTL_MS } from '../../src/domain/access/invitation-token.js';
import { REDIS_CLIENT } from '../../src/infrastructure/redis/redis-client.token.js';
import {
  invitationsPath,
  membersPath,
  seedLoneUser,
  seedMember,
  seedRole,
} from './support/access-fixtures.js';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';
import { errorCodeOf } from './support/error-code.js';
import { seedWorkspace, type TestWorkspace } from './support/workspace-fixtures.js';

const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_GONE = 410;
const HTTP_TOO_MANY_REQUESTS = 429;
const ACCEPT_PATH = '/invitations/accept';

/** Application clock that a test can move past the seven-day lifetime of an invitation. */
class MovableClock implements Clock {
  private offsetMs = 0;

  now(): Date {
    return new Date(Date.now() + this.offsetMs);
  }

  advanceMs(milliseconds: number): void {
    this.offsetMs += milliseconds;
  }
}

const newEmail = (): string => `guest-${randomUUID()}@example.com`;
const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

describe('invitations (e2e)', () => {
  const clock = new MovableClock();
  let api: ApiTestApp;
  let workspace: TestWorkspace;

  beforeAll(async () => {
    api = await createApiTestApp({
      overrides: (builder) => builder.overrideProvider(CLOCK).useValue(clock),
    });
    workspace = await seedWorkspace(api);
  });

  afterAll(async () => {
    await api.app.close();
  });

  function invite(body: object, who = workspace.owner, organizationId = workspace.organizationId) {
    return who.http.post(invitationsPath(organizationId)).send(body);
  }

  async function invited(email = newEmail(), role: 'admin' | 'member' | 'viewer' = 'member') {
    const response = await invite({ email, role });
    expect(response.status).toBe(HTTP_CREATED);
    return { email, ...createdInvitationSchema.parse(response.body) };
  }

  describe('creating', () => {
    it('answers 201 with the invitation and the token, shown this once', async () => {
      const email = newEmail();

      const response = await invite({ email, role: 'viewer' });

      expect(response.status).toBe(HTTP_CREATED);
      const created = createdInvitationSchema.parse(response.body);
      expect(created.invitation).toMatchObject({ email, role: 'viewer', customRoleId: null });
      expect(
        Date.parse(created.invitation.expiresAt) - Date.parse(created.invitation.createdAt),
      ).toBe(INVITATION_TTL_MS);
    });

    it('keeps only the sha256 of the token: the table has the hash and nowhere the token', async () => {
      const { token, invitation } = await invited();

      const rows = await api.prisma.$queryRaw<Record<string, unknown>[]>`
        SELECT * FROM invitations WHERE id = ${invitation.id}::uuid`;

      expect(rows).toHaveLength(1);
      expect(rows[0]?.['token_hash']).toBe(sha256(token));
      expect(JSON.stringify(rows)).not.toContain(token);
    });

    it('makes a token of 32 random bytes, different each time', async () => {
      const tokens = await Promise.all(Array.from({ length: 5 }, () => invited()));

      const values = tokens.map((created) => created.token);
      expect(new Set(values).size).toBe(5);
      for (const token of values) expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    });

    it('lowercases the email', async () => {
      const email = newEmail();

      const response = await invite({ email: email.toUpperCase(), role: 'member' });

      expect(createdInvitationSchema.parse(response.body).invitation.email).toBe(email);
    });

    it('refuses to invite someone who already is a member with 409 ALREADY_MEMBER', async () => {
      const own = await seedWorkspace(api);
      const member = await seedMember(api, own, { role: 'member' });

      const response = await invite(
        { email: member.email, role: 'viewer' },
        own.owner,
        own.organizationId,
      );

      expect(response.status).toBe(HTTP_CONFLICT);
      expect(errorCodeOf(response.body)).toBe('ALREADY_MEMBER');
    });

    it('replaces the open invitation of an email: the old token stops working', async () => {
      const email = newEmail();
      const guest = await seedLoneUser(api, email);
      const first = await invited(email);
      const second = await invited(email);

      const stale = await guest.http.post(ACCEPT_PATH).send({ token: first.token });
      const fresh = await guest.http.post(ACCEPT_PATH).send({ token: second.token });

      expect(stale.status).toBe(HTTP_GONE);
      expect(fresh.status).toBe(HTTP_OK);
    });

    it.each([
      ['an owner', { email: 'a@example.com', role: 'owner' }],
      ['no role', { email: 'a@example.com' }],
      ['no email', { role: 'member' }],
      ['an email that is not one', { email: 'nobody', role: 'member' }],
      ['an extra field', { email: 'a@example.com', role: 'member', token: 'x' }],
      [
        'a custom role that is not a uuid',
        { email: 'a@example.com', role: 'member', customRoleId: '1' },
      ],
    ])('refuses %s with 400', async (_label, body) => {
      const response = await invite(body);

      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(errorCodeOf(response.body)).toBe('VALIDATION_FAILED');
    });

    it('gives the invited member a custom role of the organization', async () => {
      const own = await seedWorkspace(api);
      const roleId = await seedRole(api, own.organizationId, 'Аналитик', ['board:view']);
      const email = newEmail();
      const guest = await seedLoneUser(api, email);

      const created = createdInvitationSchema.parse(
        (
          await invite(
            { email, role: 'member', customRoleId: roleId },
            own.owner,
            own.organizationId,
          )
        ).body,
      );
      await guest.http.post(ACCEPT_PATH).send({ token: created.token });

      const membership = await api.prisma.membership.findUnique({
        where: {
          organizationId_userId: { organizationId: own.organizationId, userId: guest.userId },
        },
      });
      expect(membership).toMatchObject({ role: 'member', customRoleId: roleId });
    });

    it('does not accept a custom role of another organization: it is not found', async () => {
      const other = await seedWorkspace(api);
      const foreignRoleId = await seedRole(api, other.organizationId, 'Чужая', []);

      const response = await invite({
        email: newEmail(),
        role: 'member',
        customRoleId: foreignRoleId,
      });

      expect(response.status).toBe(HTTP_NOT_FOUND);
    });

    it('does not accept a custom role on an admin invitation', async () => {
      const roleId = await seedRole(api, workspace.organizationId, `Роль ${randomUUID()}`, []);

      const response = await invite({ email: newEmail(), role: 'admin', customRoleId: roleId });

      expect(response.status).toBe(422);
    });
  });

  describe('who may', () => {
    it('lets an admin invite and refuses a member and a viewer', async () => {
      const admin = await workspace.addMember('admin');
      const member = await workspace.addMember('member');
      const viewer = await workspace.addMember('viewer');
      const body = { email: newEmail(), role: 'viewer' };

      const statuses = await Promise.all(
        [admin, member, viewer].map(async (who) => (await invite(body, who)).status),
      );

      expect(statuses).toEqual([HTTP_CREATED, HTTP_FORBIDDEN, HTTP_FORBIDDEN]);
    });

    it('does not let a member with users:create invite into a wider role than their own', async () => {
      const own = await seedWorkspace(api);
      const roleId = await seedRole(api, own.organizationId, 'Менеджер', [
        'board:view',
        'users:view',
        'users:create',
      ]);
      const manager = await seedMember(api, own, { role: 'member', customRoleId: roleId });

      const admin = await invite({ email: newEmail(), role: 'admin' }, manager, own.organizationId);
      const viewer = await invite(
        { email: newEmail(), role: 'viewer' },
        manager,
        own.organizationId,
      );

      expect(admin.status).toBe(HTTP_FORBIDDEN);
      expect(viewer.status).toBe(HTTP_FORBIDDEN);
    });

    it('refuses an outsider on every route, with the answer given for a missing organization', async () => {
      const outsider = (await seedWorkspace(api)).owner;
      const { invitation } = await invited();
      const calls = (organizationId: string) => [
        outsider.http.get(invitationsPath(organizationId)),
        outsider.http
          .post(invitationsPath(organizationId))
          .send({ email: newEmail(), role: 'viewer' }),
        outsider.http.delete(invitationsPath(organizationId, `/${invitation.id}`)),
      ];

      const foreign = await Promise.all(calls(workspace.organizationId));
      const missing = await Promise.all(calls(randomUUID()));

      expect(foreign.map((response) => response.status)).toEqual([
        HTTP_FORBIDDEN,
        HTTP_FORBIDDEN,
        HTTP_FORBIDDEN,
      ]);
      expect(foreign.map((response) => response.body as unknown)).toEqual(
        missing.map((response) => response.body as unknown),
      );
      expect(await api.prisma.invitation.count({ where: { id: invitation.id } })).toBe(1);
    });

    it('answers 401 without a token', async () => {
      const response = await request(api.server)
        .post(invitationsPath(workspace.organizationId))
        .send({ email: newEmail(), role: 'viewer' });

      expect(response.status).toBe(HTTP_UNAUTHORIZED);
    });
  });

  describe('listing and revoking', () => {
    it('lists open invitations without a token, and not those of another organization', async () => {
      const own = await seedWorkspace(api);
      const other = await seedWorkspace(api);
      const email = newEmail();
      await invite({ email, role: 'member' }, own.owner, own.organizationId);
      await invite({ email: newEmail(), role: 'member' }, other.owner, other.organizationId);

      const response = await own.owner.http.get(invitationsPath(own.organizationId));

      expect(response.status).toBe(HTTP_OK);
      const { items } = invitationListSchema.parse(response.body);
      expect(items.map((item) => item.email)).toEqual([email]);
      expect(JSON.stringify(response.body)).not.toMatch(/token/i);
    });

    it('does not list an expired invitation', async () => {
      const own = await seedWorkspace(api);
      await invite({ email: newEmail(), role: 'member' }, own.owner, own.organizationId);
      clock.advanceMs(INVITATION_TTL_MS + 1);

      const response = await own.owner.http.get(invitationsPath(own.organizationId));

      expect(invitationListSchema.parse(response.body).items).toEqual([]);
    });

    it('revokes an invitation: its token no longer works', async () => {
      const email = newEmail();
      const guest = await seedLoneUser(api, email);
      const { token, invitation } = await invited(email);

      const revoked = await workspace.owner.http.delete(
        invitationsPath(workspace.organizationId, `/${invitation.id}`),
      );
      const accepted = await guest.http.post(ACCEPT_PATH).send({ token });

      expect(revoked.status).toBe(HTTP_NO_CONTENT);
      expect(accepted.status).toBe(HTTP_GONE);
    });

    it('does not find an invitation of another organization under the own organization', async () => {
      const other = await seedWorkspace(api);
      const foreign = await invite(
        { email: newEmail(), role: 'member' },
        other.owner,
        other.organizationId,
      );
      const { invitation } = createdInvitationSchema.parse(foreign.body);

      const response = await workspace.owner.http.delete(
        invitationsPath(workspace.organizationId, `/${invitation.id}`),
      );

      expect(response.status).toBe(HTTP_NOT_FOUND);
      expect(await api.prisma.invitation.count({ where: { id: invitation.id } })).toBe(1);
    });

    it('refuses a member without users:delete', async () => {
      const member = await workspace.addMember('member');
      const { invitation } = await invited();

      const response = await member.http.delete(
        invitationsPath(workspace.organizationId, `/${invitation.id}`),
      );

      expect(response.status).toBe(HTTP_FORBIDDEN);
    });
  });

  describe('accepting', () => {
    it('makes the user a member with the invited role and spends the invitation', async () => {
      const email = newEmail();
      const guest = await seedLoneUser(api, email);
      const { token, invitation } = await invited(email, 'admin');

      const response = await guest.http.post(ACCEPT_PATH).send({ token });

      expect(response.status).toBe(HTTP_OK);
      expect(acceptedInvitationSchema.parse(response.body)).toEqual({
        organizationId: workspace.organizationId,
        role: 'admin',
      });
      expect(await api.prisma.invitation.count({ where: { id: invitation.id } })).toBe(0);
      const members = await workspace.owner.http.get(membersPath(workspace.organizationId));
      expect(JSON.stringify(members.body)).toContain(email);
    });

    it('works once: the same token a second time is 410, even for the same user', async () => {
      const email = newEmail();
      const guest = await seedLoneUser(api, email);
      const { token } = await invited(email);
      await guest.http.post(ACCEPT_PATH).send({ token });

      const again = await guest.http.post(ACCEPT_PATH).send({ token });

      expect(again.status).toBe(HTTP_GONE);
      expect(errorCodeOf(again.body)).toBe('INVITATION_INVALID');
    });

    it('lets one of two parallel accepts through and makes one membership', async () => {
      const email = newEmail();
      const guest = await seedLoneUser(api, email);
      const { token } = await invited(email);

      const responses = await Promise.all([
        guest.http.post(ACCEPT_PATH).send({ token }),
        guest.http.post(ACCEPT_PATH).send({ token }),
      ]);

      expect(responses.map((response) => response.status).sort()).toEqual([HTTP_OK, HTTP_GONE]);
      expect(
        await api.prisma.membership.count({
          where: { organizationId: workspace.organizationId, userId: guest.userId },
        }),
      ).toBe(1);
    });

    it('answers the same 410 for an unknown token, a wrong account, a spent token and an expired one', async () => {
      const email = newEmail();
      const guest = await seedLoneUser(api, email);
      const stranger = await seedLoneUser(api, newEmail());
      const spent = await invited(email);
      await guest.http.post(ACCEPT_PATH).send({ token: spent.token });
      const forStranger = await invited(newEmail());
      const lateEmail = newEmail();
      const late = await seedLoneUser(api, lateEmail);
      const expired = await invited(lateEmail);
      clock.advanceMs(INVITATION_TTL_MS);

      const answers = await Promise.all([
        guest.http.post(ACCEPT_PATH).send({ token: randomBytes(32).toString('base64url') }),
        stranger.http.post(ACCEPT_PATH).send({ token: forStranger.token }),
        guest.http.post(ACCEPT_PATH).send({ token: spent.token }),
        late.http.post(ACCEPT_PATH).send({ token: expired.token }),
      ]);

      for (const answer of answers) {
        expect(answer.status).toBe(HTTP_GONE);
        expect(errorCodeOf(answer.body)).toBe('INVITATION_INVALID');
      }
      expect(new Set(answers.map((answer) => JSON.stringify(answer.body))).size).toBe(1);
      expect(
        await api.prisma.membership.count({
          where: { userId: { in: [stranger.userId, late.userId] } },
        }),
      ).toBe(0);
    });

    it('leaves the invitation open when a wrong account tries it', async () => {
      const email = newEmail();
      const guest = await seedLoneUser(api, email);
      const stranger = await seedLoneUser(api, newEmail());
      const { token } = await invited(email);

      await stranger.http.post(ACCEPT_PATH).send({ token });
      const rightful = await guest.http.post(ACCEPT_PATH).send({ token });

      expect(rightful.status).toBe(HTTP_OK);
    });

    it('is invalid for someone who already is a member', async () => {
      const own = await seedWorkspace(api);
      const email = newEmail();
      const guest = await seedLoneUser(api, email);
      const created = createdInvitationSchema.parse(
        (await invite({ email, role: 'viewer' }, own.owner, own.organizationId)).body,
      );
      await api.prisma.membership.create({
        data: { organizationId: own.organizationId, userId: guest.userId, role: 'owner' },
      });

      const response = await guest.http.post(ACCEPT_PATH).send({ token: created.token });

      expect(response.status).toBe(HTTP_GONE);
      const membership = await api.prisma.membership.findUnique({
        where: {
          organizationId_userId: { organizationId: own.organizationId, userId: guest.userId },
        },
      });
      expect(membership?.role).toBe('owner');
    });

    it.each([
      ['no token', {}],
      ['a token of the wrong length', { token: 'abc' }],
      ['a token with characters outside base64url', { token: `${'a'.repeat(42)}!` }],
      ['an extra field', { token: 'a'.repeat(43), role: 'owner' }],
    ])('refuses %s with 400', async (_label, body) => {
      const guest = await seedLoneUser(api, newEmail());

      const response = await guest.http.post(ACCEPT_PATH).send(body);

      expect(response.status).toBe(HTTP_BAD_REQUEST);
    });

    it('needs a signed-in user', async () => {
      const response = await request(api.server)
        .post(ACCEPT_PATH)
        .send({ token: 'a'.repeat(43) });

      expect(response.status).toBe(HTTP_UNAUTHORIZED);
    });

    it('does not let the accepted member do more than the invitation said', async () => {
      const email = newEmail();
      const guest = await seedLoneUser(api, email);
      const { token } = await invited(email, 'viewer');
      await guest.http.post(ACCEPT_PATH).send({ token });

      const response = await guest.http.get(membersPath(workspace.organizationId));

      expect(response.status).toBe(HTTP_FORBIDDEN);
    });
  });

  describe('the database holds the line too', () => {
    it('refuses to store an invitation for an owner', async () => {
      await expect(
        api.prisma.invitation.create({
          data: {
            organizationId: workspace.organizationId,
            email: newEmail(),
            role: 'owner',
            tokenHash: sha256(randomUUID()),
            expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
          },
        }),
      ).rejects.toThrow();
    });

    it('refuses a token hash that is not a sha256 in hex: a token itself cannot be stored', async () => {
      await expect(
        api.prisma.invitation.create({
          data: {
            organizationId: workspace.organizationId,
            email: newEmail(),
            role: 'member',
            tokenHash: randomBytes(32).toString('base64url'),
            expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
          },
        }),
      ).rejects.toThrow();
    });
  });
});

describe('the rate limit of invitations (e2e)', () => {
  const LIMIT = 3;
  const CREATE_ADDRESS = '192.0.2.78';
  const ACCEPT_ADDRESS = '192.0.2.79';
  let api: ApiTestApp;
  let redis: Redis;

  beforeAll(async () => {
    api = await createApiTestApp({
      env: {
        TRUST_PROXY: '1',
        LOGIN_LIMIT_PER_IP: String(LIMIT),
        LOGIN_LIMIT_WINDOW_SECONDS: '60',
      },
    });
    redis = api.app.get<Redis>(REDIS_CLIENT);
  });

  afterAll(async () => {
    for (const address of [CREATE_ADDRESS, ACCEPT_ADDRESS]) {
      const keys = await redis.keys(`ratelimit:*:${address}`);
      if (keys.length > 0) await redis.del(...keys);
    }
    await api.app.close();
  });

  it('answers 429 RATE_LIMITED on the creation after the limit', async () => {
    const own = await seedWorkspace(api);
    const create = () =>
      own.owner.http
        .post(invitationsPath(own.organizationId))
        .set('X-Forwarded-For', CREATE_ADDRESS)
        .send({ email: newEmail(), role: 'viewer' });

    const within: number[] = [];
    for (let attempt = 0; attempt < LIMIT; attempt += 1) within.push((await create()).status);
    const over = await create();

    expect(within).toEqual(Array(LIMIT).fill(HTTP_CREATED));
    expect(over.status).toBe(HTTP_TOO_MANY_REQUESTS);
    expect(errorCodeOf(over.body)).toBe('RATE_LIMITED');
    expect(
      await api.prisma.invitation.count({ where: { organizationId: own.organizationId } }),
    ).toBe(LIMIT);
  });

  it('answers 429 RATE_LIMITED on accepting after the limit, guessed tokens included', async () => {
    const guest = await seedLoneUser(api, newEmail());
    const guess = () =>
      guest.http
        .post(ACCEPT_PATH)
        .set('X-Forwarded-For', ACCEPT_ADDRESS)
        .send({ token: randomBytes(32).toString('base64url') });

    const within: number[] = [];
    for (let attempt = 0; attempt < LIMIT; attempt += 1) within.push((await guess()).status);
    const over = await guess();

    expect(within).toEqual(Array(LIMIT).fill(HTTP_GONE));
    expect(over.status).toBe(HTTP_TOO_MANY_REQUESTS);
    expect(errorCodeOf(over.body)).toBe('RATE_LIMITED');
  });
});
