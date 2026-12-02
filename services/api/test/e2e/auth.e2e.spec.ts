import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { currentUserProfileSchema, sessionResponseSchema } from '@omniboard/contracts';
import { SignJWT } from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { CLOCK } from '../../src/application/clock.port.js';
import {
  API_ORIGIN,
  CLIENT_ORIGIN,
  EVIL_ORIGIN,
  OTHER_CLIENT_ORIGIN,
  TEST_PASSWORD,
  pageMessage,
  postLoginForm,
  postRefresh,
  postRegisterForm,
  refreshCookieHeader,
  refreshCookieLine,
  registerAccount,
  registerFields,
  setCookieLines,
  uniqueEmail,
} from './support/auth-requests.js';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';

const MILLISECONDS_PER_SECOND = 1000;
const REUSE_WINDOW_PASSED_MS = 11 * MILLISECONDS_PER_SECOND;
const ACCESS_TOKEN_TTL_SECONDS = 900;
const REFRESH_COOKIE_MAX_AGE_SECONDS = 2_592_000;

const tokenPayloadSchema = z.looseObject({ iat: z.number(), exp: z.number(), sub: z.string() });

/** A manually advanced clock that replaces the one the API reads. */
class TestClock {
  private offsetMs = 0;

  now(): Date {
    return new Date(Date.now() + this.offsetMs);
  }

  advance(milliseconds: number): void {
    this.offsetMs += milliseconds;
  }
}

function decodePayload(token: string): z.infer<typeof tokenPayloadSchema> {
  const payload = token.split('.')[1] ?? '';
  return tokenPayloadSchema.parse(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')));
}

function base64Url(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

describe('auth endpoints (e2e)', () => {
  const clock = new TestClock();
  let api: ApiTestApp;

  beforeAll(async () => {
    api = await createApiTestApp({
      overrides: (builder) => builder.overrideProvider(CLOCK).useValue(clock),
    });
  });

  afterAll(async () => {
    await api.app.close();
  });

  describe('A1: registration', () => {
    it('creates the organization, the user and an owner membership, and stores only an argon2id hash', async () => {
      const fields = registerFields({ organizationName: 'Контур регистрации' });

      const response = await postRegisterForm(api.server, fields);

      expect(response.status).toBe(303);
      expect(response.headers['location']).toBe(`${CLIENT_ORIGIN}/`);
      const user = await api.prisma.user.findUniqueOrThrow({
        where: { email: fields.email },
        include: { memberships: { include: { organization: true } } },
      });
      expect(user.displayName).toBe(fields.displayName);
      expect(user.memberships).toHaveLength(1);
      expect(user.memberships[0]?.role).toBe('owner');
      expect(user.memberships[0]?.organization.name).toBe('Контур регистрации');
      expect(user.passwordHash).toMatch(/^\$argon2id\$/);
      expect(user.passwordHash).not.toContain(fields.password);
    });

    it('answers 409 on the page for an email that is already registered, and creates nothing', async () => {
      const fields = registerFields();
      await postRegisterForm(api.server, fields);
      const secondName = `Другая ${randomUUID()}`;

      const response = await postRegisterForm(api.server, {
        ...fields,
        organizationName: secondName,
      });

      expect(response.status).toBe(409);
      expect(pageMessage(response.text)).toBe('Пользователь с таким email уже зарегистрирован');
      expect(refreshCookieLine(response)).toBeUndefined();
      expect(await api.prisma.organization.count({ where: { name: secondName } })).toBe(0);
    });
  });

  describe('A2 and C7: sign-in and the refresh cookie', () => {
    it('redirects with 303 and sets the cookie with every protective attribute', async () => {
      const { fields } = await registerAccount(api.server);

      const response = await postLoginForm(api.server, fields);

      expect(response.status).toBe(303);
      expect(response.headers['location']).toBe(`${CLIENT_ORIGIN}/`);
      const attributes = (refreshCookieLine(response) ?? '').split('; ');
      expect(attributes[0]).toMatch(/^ob_refresh=[A-Za-z0-9._-]+$/);
      expect(attributes.slice(1).sort()).toEqual(
        [
          'HttpOnly',
          `Max-Age=${String(REFRESH_COOKIE_MAX_AGE_SECONDS)}`,
          'Path=/auth',
          'SameSite=Strict',
          'Secure',
        ].sort(),
      );
      expect(response.headers['cache-control']).toBe('no-store');
    });

    it('issues an access JWT that lives exactly 900 seconds and names the user', async () => {
      const { fields, cookie } = await registerAccount(api.server);

      const response = await postRefresh(api.server, cookie);

      const session = sessionResponseSchema.parse(response.body);
      expect(response.status).toBe(200);
      expect(session.expiresInSeconds).toBe(ACCESS_TOKEN_TTL_SECONDS);
      expect(session.user.email).toBe(fields.email);
      const payload = decodePayload(session.accessToken);
      expect(payload.exp - payload.iat).toBe(ACCESS_TOKEN_TTL_SECONDS);
      expect(payload.sub).toBe(session.user.id);
    });

    it('sets the same attributes on the rotated cookie of a refresh', async () => {
      const { cookie } = await registerAccount(api.server);

      const response = await postRefresh(api.server, cookie);

      const attributes = (refreshCookieLine(response) ?? '').split('; ').slice(1).sort();
      expect(attributes).toEqual(
        [
          'HttpOnly',
          `Max-Age=${String(REFRESH_COOKIE_MAX_AGE_SECONDS)}`,
          'Path=/auth',
          'SameSite=Strict',
          'Secure',
        ].sort(),
      );
    });

    it('answers a wrong password and an unknown email with the same 401 and the same message', async () => {
      const { fields } = await registerAccount(api.server);

      const wrongPassword = await postLoginForm(api.server, {
        ...fields,
        password: 'not the password',
      });
      const unknownEmail = await postLoginForm(api.server, {
        email: uniqueEmail(),
        password: TEST_PASSWORD,
      });

      expect(wrongPassword.status).toBe(401);
      expect(unknownEmail.status).toBe(401);
      expect(pageMessage(wrongPassword.text)).toBe('Неверный email или пароль');
      expect(pageMessage(unknownEmail.text)).toBe(pageMessage(wrongPassword.text));
      expect(refreshCookieLine(wrongPassword)).toBeUndefined();
      expect(refreshCookieLine(unknownEmail)).toBeUndefined();
    });
  });

  describe('A3 and C3: rotation and reuse detection', () => {
    it('rotates the cookie on refresh', async () => {
      const { cookie } = await registerAccount(api.server);

      const response = await postRefresh(api.server, cookie);

      expect(response.status).toBe(200);
      expect(refreshCookieHeader(response)).not.toBe(cookie);
    });

    it('revokes the whole family when the old token returns after the 10-second window', async () => {
      const { cookie: first } = await registerAccount(api.server);
      const rotated = await postRefresh(api.server, first);
      const second = refreshCookieHeader(rotated);

      clock.advance(REUSE_WINDOW_PASSED_MS);
      const replay = await postRefresh(api.server, first);
      const afterReplay = await postRefresh(api.server, second);

      expect(rotated.status).toBe(200);
      expect(replay.status).toBe(401);
      expect(afterReplay.status).toBe(401);
    });

    it('answers 401 without a cookie, with a malformed token and with an unknown family', async () => {
      const withoutCookie = await postRefresh(api.server, undefined);
      const malformed = await postRefresh(api.server, 'ob_refresh=not-a-token');
      const unknown = await postRefresh(
        api.server,
        'ob_refresh=0b7d3a52-6c1e-4f5a-9a77-3e2d8b1c4f90.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      );

      for (const response of [withoutCookie, malformed, unknown]) {
        expect(response.status).toBe(401);
        expect(refreshCookieLine(response)).toBeUndefined();
      }
    });
  });

  describe('A4: two clients refresh at the same time', () => {
    it('gives both an access token, sets the cookie for one only and keeps the family alive', async () => {
      const { cookie } = await registerAccount(api.server);

      const [first, second] = await Promise.all([
        postRefresh(api.server, cookie),
        postRefresh(api.server, cookie),
      ]);

      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
      expect(sessionResponseSchema.parse(first.body).accessToken).toBeTruthy();
      expect(sessionResponseSchema.parse(second.body).accessToken).toBeTruthy();
      const issued = [first, second].filter(
        (response) => refreshCookieLine(response) !== undefined,
      );
      expect(issued).toHaveLength(1);
      const next = await postRefresh(api.server, refreshCookieHeader(issued[0] ?? first));
      expect(next.status).toBe(200);
    });
  });

  describe('A5: logout', () => {
    it('revokes the current family and clears the cookie', async () => {
      const { cookie } = await registerAccount(api.server);

      const response = await request(api.server)
        .post('/auth/logout')
        .set('Origin', CLIENT_ORIGIN)
        .set('Cookie', cookie);
      const afterLogout = await postRefresh(api.server, cookie);

      expect(response.status).toBe(204);
      expect(refreshCookieLine(response)).toMatch(/^ob_refresh=; Max-Age=0; /);
      expect(afterLogout.status).toBe(401);
    });

    it('is quiet and still clears the cookie when there is none', async () => {
      const response = await request(api.server).post('/auth/logout').set('Origin', CLIENT_ORIGIN);

      expect(response.status).toBe(204);
      expect(refreshCookieLine(response)).toMatch(/Max-Age=0/);
    });

    it('revokes every family of the user on logout-all and leaves other users alone', async () => {
      const { fields, cookie: firstDevice } = await registerAccount(api.server);
      const secondDevice = refreshCookieHeader(await postLoginForm(api.server, fields));
      const stranger = await registerAccount(api.server);
      const session = sessionResponseSchema.parse(
        (await postRefresh(api.server, firstDevice)).body,
      );

      const response = await request(api.server)
        .post('/auth/logout-all')
        .set('Authorization', `Bearer ${session.accessToken}`);

      expect(response.status).toBe(204);
      expect(refreshCookieLine(response)).toMatch(/Max-Age=0/);
      expect((await postRefresh(api.server, firstDevice)).status).toBe(401);
      expect((await postRefresh(api.server, secondDevice)).status).toBe(401);
      expect((await postRefresh(api.server, stranger.cookie)).status).toBe(200);
    });

    it('answers 401 on logout-all without a token', async () => {
      const response = await request(api.server).post('/auth/logout-all');

      expect(response.status).toBe(401);
    });
  });

  describe('C6: CSRF on the cookie and form endpoints', () => {
    it('answers 403 to a refresh from a foreign origin and leaves the cookie valid', async () => {
      const { cookie } = await registerAccount(api.server);

      const response = await postRefresh(api.server, cookie, EVIL_ORIGIN);

      expect(response.status).toBe(403);
      expect(setCookieLines(response)).toEqual([]);
      expect((await postRefresh(api.server, cookie)).status).toBe(200);
    });

    it('answers 403 to a refresh and a logout without an Origin header', async () => {
      const { cookie } = await registerAccount(api.server);

      const refresh = await postRefresh(api.server, cookie, null);
      const logout = await request(api.server).post('/auth/logout').set('Cookie', cookie);

      expect(refresh.status).toBe(403);
      expect(logout.status).toBe(403);
      expect((await postRefresh(api.server, cookie)).status).toBe(200);
    });

    it('accepts a refresh from either client origin and from the API origin', async () => {
      const { cookie } = await registerAccount(api.server);

      for (const origin of [CLIENT_ORIGIN, OTHER_CLIENT_ORIGIN, API_ORIGIN]) {
        const response = await postRefresh(api.server, cookie, origin);
        expect(response.status).toBe(200);
      }
    });

    it('answers 403 to the sign-in and registration forms posted from a client origin or without Origin', async () => {
      const fields = registerFields();
      await postRegisterForm(api.server, fields);

      for (const origin of [CLIENT_ORIGIN, EVIL_ORIGIN, null]) {
        const login = await postLoginForm(api.server, fields, { origin });
        const register = await postRegisterForm(api.server, registerFields(), { origin });
        expect(login.status).toBe(403);
        expect(register.status).toBe(403);
        expect(setCookieLines(login)).toEqual([]);
      }
    });
  });

  describe('A8: the sign-in journal', () => {
    it('records every attempt with the outcome, the address and a user agent cut to 256 characters, and no email or password', async () => {
      const { fields } = await registerAccount(api.server);
      const userAgent = `journal-agent/${'x'.repeat(300)}`;
      const startedAt = clock.now();

      await postLoginForm(api.server, fields, { userAgent });
      await postLoginForm(api.server, { ...fields, password: 'wrong password!' }, { userAgent });
      await postLoginForm(
        api.server,
        { email: uniqueEmail(), password: 'wrong password!' },
        { userAgent },
      );

      const events = await api.prisma.loginEvent.findMany({
        where: { occurredAt: { gte: startedAt }, userAgent: { startsWith: 'journal-agent/' } },
        orderBy: { occurredAt: 'asc' },
      });
      expect(events.map((event) => event.outcome)).toEqual([
        'success',
        'invalid_credentials',
        'invalid_credentials',
      ]);
      expect(events[0]?.userId).not.toBeNull();
      expect(events[2]?.userId).toBeNull();
      for (const event of events) {
        expect(event.userAgent).toHaveLength(256);
        expect(JSON.stringify(event)).not.toContain(fields.email);
        expect(JSON.stringify(event)).not.toContain(fields.password);
      }
    });
  });

  describe('C4: GET /auth/me with forged tokens', () => {
    const secretKey = (secret: string) => new TextEncoder().encode(secret);

    async function signed(
      user: { id: string },
      options: {
        secret?: string;
        audience?: string;
        issuedAtSeconds?: number;
        ttlSeconds?: number;
      } = {},
    ): Promise<string> {
      const issuedAt = options.issuedAtSeconds ?? Math.floor(Date.now() / MILLISECONDS_PER_SECOND);
      return new SignJWT({})
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(user.id)
        .setIssuer(api.config.apiPublicOrigin)
        .setAudience(options.audience ?? api.config.apiPublicOrigin)
        .setIssuedAt(issuedAt)
        .setExpirationTime(issuedAt + (options.ttlSeconds ?? ACCESS_TOKEN_TTL_SECONDS))
        .sign(secretKey(options.secret ?? api.config.jwtAccessSecret));
    }

    async function me(token: string | undefined) {
      const call = request(api.server).get('/auth/me');
      return token === undefined ? call : call.set('Authorization', `Bearer ${token}`);
    }

    it('returns the user for a genuine token', async () => {
      const { fields, cookie } = await registerAccount(api.server);
      const session = sessionResponseSchema.parse((await postRefresh(api.server, cookie)).body);

      const response = await me(session.accessToken);

      expect(response.status).toBe(200);
      const { memberships, ...identity } = currentUserProfileSchema.parse(response.body);
      expect(identity).toEqual(session.user);
      expect(response.body).toMatchObject({ email: fields.email });
      expect(response.headers['cache-control']).toBe('no-store');
      expect(memberships).toHaveLength(1);
      expect(memberships[0]).toMatchObject({
        organizationName: fields.organizationName,
        role: 'owner',
      });
    });

    it('lists only the memberships of the token owner', async () => {
      const first = await registerAccount(api.server);
      const second = await registerAccount(api.server);
      const firstSession = sessionResponseSchema.parse(
        (await postRefresh(api.server, first.cookie)).body,
      );
      const secondSession = sessionResponseSchema.parse(
        (await postRefresh(api.server, second.cookie)).body,
      );

      const firstProfile = currentUserProfileSchema.parse(
        (await me(firstSession.accessToken)).body,
      );
      const secondProfile = currentUserProfileSchema.parse(
        (await me(secondSession.accessToken)).body,
      );

      expect(firstProfile.memberships).toHaveLength(1);
      expect(secondProfile.memberships).toHaveLength(1);
      expect(firstProfile.memberships[0]?.organizationName).toBe(first.fields.organizationName);
      expect(secondProfile.memberships[0]?.organizationId).not.toBe(
        firstProfile.memberships[0]?.organizationId,
      );
    });

    it('rejects a token signed with another secret, for another audience, expired, or with alg none', async () => {
      const { cookie } = await registerAccount(api.server);
      const { user } = sessionResponseSchema.parse((await postRefresh(api.server, cookie)).body);
      const now = Math.floor(Date.now() / MILLISECONDS_PER_SECOND);
      const none = `${base64Url({ alg: 'none', typ: 'JWT' })}.${base64Url({
        sub: user.id,
        iss: api.config.apiPublicOrigin,
        aud: api.config.apiPublicOrigin,
        iat: now,
        exp: now + ACCESS_TOKEN_TTL_SECONDS,
      })}.`;
      const forged = [
        await signed(user, { secret: 'another-secret-another-secret-another-secret' }),
        await signed(user, { audience: 'https://other-api.example' }),
        await signed(user, { issuedAtSeconds: now - 2 * ACCESS_TOKEN_TTL_SECONDS }),
        none,
        'not-a-jwt',
      ];

      for (const token of forged) {
        expect((await me(token)).status).toBe(401);
      }
    });

    it('rejects a missing header, a wrong scheme and an empty token', async () => {
      const { cookie } = await registerAccount(api.server);
      const { accessToken } = sessionResponseSchema.parse(
        (await postRefresh(api.server, cookie)).body,
      );

      expect((await me(undefined)).status).toBe(401);
      const basic = await request(api.server)
        .get('/auth/me')
        .set('Authorization', `Basic ${accessToken}`);
      const empty = await request(api.server).get('/auth/me').set('Authorization', 'Bearer ');
      expect(basic.status).toBe(401);
      expect(empty.status).toBe(401);
    });
  });

  describe('C14: logs and error bodies', () => {
    it('keep the email, the password and the tokens out of the log and out of the error responses', async () => {
      const { fields, cookie } = await registerAccount(api.server);
      const written: string[] = [];
      const capture = (...args: unknown[]) => {
        written.push(args.map((arg) => JSON.stringify(arg)).join(' '));
      };
      api.app.useLogger({
        log: capture,
        error: capture,
        warn: capture,
        debug: capture,
        verbose: capture,
      });
      Logger.flush();

      try {
        const wrongLogin = await postLoginForm(api.server, {
          ...fields,
          password: 'a wrong password',
        });
        await postRefresh(api.server, cookie);
        clock.advance(REUSE_WINDOW_PASSED_MS);
        const replay = await postRefresh(api.server, cookie);
        const leaks = [...written, JSON.stringify(replay.body)].join('\n');
        const secrets = [
          fields.email,
          fields.password,
          'a wrong password',
          cookie.split('=')[1] ?? '',
        ];
        expect(replay.status).toBe(401);
        expect(wrongLogin.text).not.toContain('a wrong password');
        expect(wrongLogin.text).not.toContain(fields.password);
        for (const secret of secrets) {
          expect(secret).not.toBe('');
          expect(leaks).not.toContain(secret);
        }
      } finally {
        api.app.useLogger(false);
      }
    });
  });
});
