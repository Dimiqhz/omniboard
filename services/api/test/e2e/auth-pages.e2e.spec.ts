import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FORM_BODY_LIMIT_BYTES } from '../../src/presentation/http/configure-http-app.js';
import {
  API_ORIGIN,
  CLIENT_ORIGIN,
  EVIL_ORIGIN,
  OTHER_CLIENT_ORIGIN,
  TEST_PASSWORD,
  pageMessage,
  postLoginForm,
  postRegisterForm,
  refreshCookieLine,
  registerAccount,
  registerFields,
  uniqueEmail,
} from './support/auth-requests.js';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';

const HOSTILE_REDIRECTS = [
  'https://evil.example',
  '//evil.example',
  `${CLIENT_ORIGIN}@evil.example`,
  'javascript:alert(1)',
  `${CLIENT_ORIGIN}.evil.example`,
  '/\\evil.example',
  'data:text/html,<script>alert(1)</script>',
  'http://127.0.0.1:9999',
];

function directiveOf(policy: string | undefined, name: string): string[] {
  const directive = (policy ?? '').split('; ').find((entry) => entry.startsWith(`${name} `));
  return directive === undefined ? [] : directive.split(' ').slice(1);
}

function browserFormOrigin(referrerPolicy: string | undefined): string {
  return referrerPolicy === 'no-referrer' ? 'null' : API_ORIGIN;
}

describe('sign-in and registration pages (e2e)', () => {
  let api: ApiTestApp;

  beforeAll(async () => {
    api = await createApiTestApp();
  });

  afterAll(async () => {
    await api.app.close();
  });

  function getPage(path: string, redirect: string | string[] | undefined) {
    const call = request(api.server).get(path);
    return redirect === undefined ? call : call.query({ redirect });
  }

  describe('A6 and C5: the redirect parameter', () => {
    it.each(['/auth/login', '/auth/register'])(
      'serves %s for an allowed client origin',
      async (path) => {
        const response = await getPage(path, `${OTHER_CLIENT_ORIGIN}/users`);

        expect(response.status).toBe(200);
        expect(response.headers['content-type']).toMatch(/^text\/html; charset=utf-8/);
        expect(response.text).toContain(`name="redirect" value="${OTHER_CLIENT_ORIGIN}/users"`);
      },
    );

    it.each(HOSTILE_REDIRECTS)(
      'answers 400 without a page or a Location for %s',
      async (redirect) => {
        for (const path of ['/auth/login', '/auth/register']) {
          const response = await getPage(path, redirect);

          expect(response.status).toBe(400);
          expect(response.headers['location']).toBeUndefined();
          expect(response.text).not.toContain('<form');
        }
      },
    );

    it('answers 400 for a missing redirect and for a repeated one', async () => {
      expect((await getPage('/auth/login', undefined)).status).toBe(400);
      expect((await getPage('/auth/login', [CLIENT_ORIGIN, EVIL_ORIGIN])).status).toBe(400);
    });

    it('re-checks the redirect on submit: a forged hidden field gets 400, no sign-in and no cookie', async () => {
      const fields = registerFields();
      await postRegisterForm(api.server, fields);

      const response = await postLoginForm(api.server, fields, { redirect: EVIL_ORIGIN });

      expect(response.status).toBe(400);
      expect(response.headers['location']).toBeUndefined();
      expect(refreshCookieLine(response)).toBeUndefined();
    });
  });

  describe('the documents the registration form links to', () => {
    it.each([
      ['/auth/policy', 'Политика обработки данных'],
      ['/auth/consent', 'Согласие на обработку персональных данных'],
    ])('serves %s as a marked draft with the same CSP as the forms', async (path, title) => {
      const response = await getPage(path, CLIENT_ORIGIN);

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/^text\/html; charset=utf-8/);
      expect(response.text).toContain(`<h1>${title}</h1>`);
      expect(response.text).toContain('Черновик.');
      expect(response.text).toContain('<span class="need">[нужно:');
      expect(response.headers['cache-control']).toBe('no-store');
      expect(directiveOf(response.headers['content-security-policy'], 'default-src')).toEqual([
        "'none'",
      ]);
      expect(response.headers['content-security-policy']).not.toContain('script-src');
    });

    it('is linked from the registration page with the redirect kept', async () => {
      const response = await getPage('/auth/register', CLIENT_ORIGIN);

      const redirect = encodeURIComponent(new URL(CLIENT_ORIGIN).href);
      expect(response.text).toContain(`href="/auth/policy?redirect=${redirect}"`);
      expect(response.text).toContain(`href="/auth/consent?redirect=${redirect}"`);
      expect(response.text).toContain('type="checkbox" name="consent" value="on" required');
    });

    it.each(HOSTILE_REDIRECTS)(
      'answers 400 for the redirect %s, like the forms',
      async (redirect) => {
        for (const path of ['/auth/policy', '/auth/consent']) {
          const response = await getPage(path, redirect);

          expect(response.status).toBe(400);
          expect(response.text).not.toContain('<article');
        }
      },
    );
  });

  describe('C8: headers of the page', () => {
    it('sets a CSP with default-src none, no inline source, frame-ancestors none and a form-action without a wildcard', async () => {
      const response = await getPage('/auth/login', CLIENT_ORIGIN);

      const policy = response.headers['content-security-policy'];
      expect(directiveOf(policy, 'default-src')).toEqual(["'none'"]);
      expect(directiveOf(policy, 'style-src')).toEqual(["'self'"]);
      expect(directiveOf(policy, 'frame-ancestors')).toEqual(["'none'"]);
      expect(directiveOf(policy, 'form-action')).toEqual([
        "'self'",
        ...api.config.authAllowedOrigins,
      ]);
      expect(policy).not.toContain('*');
      expect(policy).not.toContain('unsafe-inline');
    });

    it.each(['/auth/login', '/auth/register', '/auth/policy', '/auth/consent'])(
      'serves %s with Referrer-Policy same-origin, never no-referrer',
      async (path) => {
        const response = await getPage(path, CLIENT_ORIGIN);

        expect(response.headers['referrer-policy']).toBe('same-origin');
      },
    );

    it('keeps Referrer-Policy same-origin on the page shown after a failed sign-in', async () => {
      const response = await postLoginForm(api.server, { email: 'not-an-email', password: '' });

      expect(response.status).toBe(422);
      expect(response.headers['referrer-policy']).toBe('same-origin');
    });

    it('is never cached and is not sniffed', async () => {
      const response = await getPage('/auth/register', CLIENT_ORIGIN);

      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers['x-content-type-options']).toBe('nosniff');
    });

    it('serves the stylesheet as text/css, uncached, with no gradient', async () => {
      const response = await request(api.server).get('/auth/login.css');

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/^text\/css/);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.text).toContain('--bg-page');
      expect(response.text).toContain('@media (prefers-color-scheme:light)');
      expect(response.text).not.toMatch(/gradient/i);
    });

    it('does not echo a hostile email into the markup after a failed sign-in', async () => {
      const hostile = `"><script>alert(1)</script>@example.com`;

      const response = await postLoginForm(api.server, { email: hostile, password: TEST_PASSWORD });

      expect(response.text).not.toContain('<script>alert');
      expect(response.headers['content-security-policy']).toContain("default-src 'none'");
    });
  });

  describe('form submission', () => {
    it('shows 401 on the same page, with the typed email and an empty password field', async () => {
      const { fields } = await registerAccount(api.server);

      const response = await postLoginForm(api.server, { ...fields, password: 'wrong password' });

      expect(response.status).toBe(401);
      expect(pageMessage(response.text)).toBe('Неверный email или пароль');
      expect(response.text).toContain(`value="${fields.email}"`);
      expect(response.text).not.toContain('wrong password');
      expect(response.text).toContain(`name="redirect" value="${CLIENT_ORIGIN}/"`);
    });

    it('shows 422 for a malformed email or an empty password without calling the handler', async () => {
      const userAgent = `pages-e2e-${randomUUID()}`;

      const response = await postLoginForm(
        api.server,
        { email: 'not-an-email', password: '' },
        { userAgent },
      );

      expect(response.status).toBe(422);
      expect(pageMessage(response.text)).toBe('Введите email и пароль');
      expect(await api.prisma.loginEvent.count({ where: { userAgent } })).toBe(0);
    });

    it('names the invalid field on the registration page and keeps what was typed', async () => {
      const fields = registerFields({ password: 'short', organizationName: 'Контур формы' });

      const response = await postRegisterForm(api.server, fields);

      expect(response.status).toBe(422);
      expect(pageMessage(response.text)).toBe('Пароль должен быть длиной от 12 до 128 символов');
      expect(response.text).toContain('value="Контур формы"');
      expect(response.text).not.toContain('value="short"');
      expect(await api.prisma.user.count({ where: { email: fields.email } })).toBe(0);
    });

    it('treats a repeated or missing field as invalid, not as a crash', async () => {
      const response = await request(api.server)
        .post('/auth/login')
        .set('Origin', API_ORIGIN)
        .type('form')
        .send(
          `redirect=${encodeURIComponent(CLIENT_ORIGIN)}&email=a%40example.com&email=b%40example.com`,
        );

      expect(response.status).toBe(422);
    });

    it('submits the forms with the Origin a browser derives from the Referrer-Policy of the page', async () => {
      const registerPage = await getPage('/auth/register', CLIENT_ORIGIN);
      const fields = registerFields({ email: uniqueEmail() });

      const registered = await postRegisterForm(api.server, fields, {
        origin: browserFormOrigin(registerPage.headers['referrer-policy']),
      });
      const loginPage = await getPage('/auth/login', CLIENT_ORIGIN);
      const signedIn = await postLoginForm(api.server, fields, {
        origin: browserFormOrigin(loginPage.headers['referrer-policy']),
      });

      expect(registered.status).toBe(303);
      expect(signedIn.status).toBe(303);
    });

    it('registers a new account from the page and redirects to the client', async () => {
      const response = await postRegisterForm(
        api.server,
        registerFields({ email: uniqueEmail() }),
        {
          redirect: `${OTHER_CLIENT_ORIGIN}/`,
        },
      );

      expect(response.status).toBe(303);
      expect(response.headers['location']).toBe(`${OTHER_CLIENT_ORIGIN}/`);
    });

    it('refuses a registration without the consent box with 400, a message and no account', async () => {
      const fields = registerFields({
        consent: undefined,
        organizationName: 'Контур без согласия',
      });

      const response = await postRegisterForm(api.server, fields);

      expect(response.status).toBe(400);
      expect(pageMessage(response.text)).toBe('Нужно согласие на обработку персональных данных');
      expect(response.headers['location']).toBeUndefined();
      expect(refreshCookieLine(response)).toBeUndefined();
      expect(response.text).toContain('value="Контур без согласия"');
      expect(await api.prisma.user.count({ where: { email: fields.email } })).toBe(0);
      expect(await api.prisma.organization.count({ where: { name: 'Контур без согласия' } })).toBe(
        0,
      );
    });

    it.each(['', 'yes', 'true', 'off'])(
      'accepts only the value of the box as the consent: %j is refused',
      async (consent) => {
        const fields = registerFields({ consent });

        const response = await postRegisterForm(api.server, fields);

        expect(response.status).toBe(400);
        expect(await api.prisma.user.count({ where: { email: fields.email } })).toBe(0);
      },
    );

    it('stores the time of the consent with the new user', async () => {
      const fields = registerFields();
      const before = Date.now();

      const response = await postRegisterForm(api.server, fields);

      expect(response.status).toBe(303);
      const user = await api.prisma.user.findUniqueOrThrow({ where: { email: fields.email } });
      expect(user.consentGivenAt).not.toBeNull();
      const givenAt = user.consentGivenAt?.getTime() ?? 0;
      expect(givenAt).toBeGreaterThanOrEqual(before - 1_000);
      expect(givenAt).toBeLessThanOrEqual(Date.now() + 1_000);
    });

    it('answers 413 for a form body over 16 KiB, before any handler runs', async () => {
      const response = await request(api.server)
        .post('/auth/login')
        .set('Origin', API_ORIGIN)
        .type('form')
        .send(
          `redirect=${encodeURIComponent(CLIENT_ORIGIN)}&password=${'a'.repeat(FORM_BODY_LIMIT_BYTES)}`,
        );

      expect(response.status).toBe(413);
    });
  });

  describe('CORS', () => {
    it('answers the preflight of the refresh call for a client origin with credentials allowed', async () => {
      const response = await request(api.server)
        .options('/auth/refresh')
        .set('Origin', CLIENT_ORIGIN)
        .set('Access-Control-Request-Method', 'POST');

      expect(response.status).toBe(204);
      expect(response.headers['access-control-allow-origin']).toBe(CLIENT_ORIGIN);
      expect(response.headers['access-control-allow-credentials']).toBe('true');
      expect(response.headers['vary']).toContain('Origin');
    });

    it('grants nothing to a foreign origin, on the preflight and on the call itself', async () => {
      const preflight = await request(api.server)
        .options('/auth/refresh')
        .set('Origin', EVIL_ORIGIN)
        .set('Access-Control-Request-Method', 'POST');
      const call = await request(api.server).post('/auth/refresh').set('Origin', EVIL_ORIGIN);

      expect(preflight.headers['access-control-allow-origin']).toBeUndefined();
      expect(call.headers['access-control-allow-origin']).toBeUndefined();
      expect(call.status).toBe(403);
    });

    it('lets a client read the 401 of a refresh, so the client can send the user to the sign-in page', async () => {
      const response = await request(api.server).post('/auth/refresh').set('Origin', CLIENT_ORIGIN);

      expect(response.status).toBe(401);
      expect(response.headers['access-control-allow-origin']).toBe(CLIENT_ORIGIN);
      expect(response.headers['access-control-allow-credentials']).toBe('true');
    });
  });
});
