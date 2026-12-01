import { describe, expect, it } from 'vitest';
import {
  AUTH_STYLESHEET,
  authPageContentSecurityPolicy,
  renderAuthPage,
  type AuthPageModel,
} from './login-page.js';

const REDIRECT = 'http://127.0.0.1:5173/';
const HOSTILE_EMAIL = `"><script>alert(1)</script><img src=x onerror='alert(2)'>`;
const HOSTILE_MESSAGE = `<script>alert(3)</script>"onerror=`;

function render(overrides: Partial<AuthPageModel> = {}): string {
  return renderAuthPage({ kind: 'login', redirect: REDIRECT, ...overrides });
}

function tagNames(html: string): string[] {
  return [...html.matchAll(/<([a-z][a-z0-9]*)/g)].map((match) => match[1] ?? '');
}

describe('renderAuthPage', () => {
  it('posts the login form to /auth/login with the redirect in a hidden field', () => {
    const html = render();

    expect(html).toContain('<form method="post" action="/auth/login">');
    expect(html).toContain(`<input type="hidden" name="redirect" value="${REDIRECT}">`);
    expect(html).toContain('name="email"');
    expect(html).toContain('type="password"');
    expect(html).toContain('<title>Вход — OmniBoard</title>');
  });

  it('posts the registration form to /auth/register with the name, organization and a 12-character minimum', () => {
    const html = render({ kind: 'register' });

    expect(html).toContain('action="/auth/register"');
    expect(html).toContain('name="displayName"');
    expect(html).toContain('name="organizationName"');
    expect(html).toContain('minlength="12"');
  });

  it('asks the registration form for a consent box and links the policy and the consent text', () => {
    const html = render({ kind: 'register' });
    const redirect = encodeURIComponent(REDIRECT);

    expect(html).toContain('<input type="checkbox" name="consent" value="on" required>');
    expect(html).toContain(`href="/auth/policy?redirect=${redirect}"`);
    expect(html).toContain(`href="/auth/consent?redirect=${redirect}"`);
    expect(html).toContain('Политика обработки данных');
    expect(html).toContain('Согласие на обработку данных');
  });

  it('has no consent box on the sign-in form, which only links the policy', () => {
    const html = render();

    expect(html).not.toContain('type="checkbox"');
    expect(html).toContain('href="/auth/policy?redirect=');
    expect(html).not.toContain('href="/auth/consent');
  });

  it('opens the documents in a new tab without an opener, so the typed form survives', () => {
    const html = render({ kind: 'register' });

    expect(html).toContain('target="_blank" rel="noopener noreferrer"');
  });

  it('declares both color schemes', () => {
    expect(render()).toContain('<meta name="color-scheme" content="dark light">');
  });

  it('links to the other page and keeps the redirect, URL-encoded', () => {
    expect(render()).toContain(`href="/auth/register?redirect=${encodeURIComponent(REDIRECT)}"`);
    expect(render({ kind: 'register' })).toContain('href="/auth/login?redirect=');
  });

  it('encodes a hostile email, so no markup of the input reaches the page', () => {
    const html = render({ email: HOSTILE_EMAIL });

    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(tagNames(html)).not.toContain('script');
    expect(tagNames(html)).not.toContain('img');
  });

  it('encodes a hostile message, redirect, name and organization', () => {
    const html = render({
      kind: 'register',
      message: HOSTILE_MESSAGE,
      redirect: `http://127.0.0.1:5173/"><script>x</script>`,
      displayName: HOSTILE_EMAIL,
      organizationName: HOSTILE_EMAIL,
    });

    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img');
    expect(html).toContain('&quot;onerror=');
  });

  it('does not let a quote in a value end its attribute', () => {
    const html = render({ email: `a" autofocus onfocus="alert(1)` });

    expect(html).toContain('value="a&quot; autofocus onfocus=&quot;alert(1)"');
    expect(html).not.toMatch(/value="a" autofocus/);
  });

  it('shows the message in an alert region and never echoes a password', () => {
    const html = render({ message: 'Неверный email или пароль' });

    expect(html).toContain('<p class="error" role="alert">Неверный email или пароль</p>');
    expect(html).not.toMatch(/name="password"[^>]*value=/);
  });

  it('has no inline script, inline style or event-handler attribute of its own', () => {
    const html = render({ kind: 'register' });

    expect(html).not.toContain('<script');
    expect(html).not.toContain('<style');
    expect(html).not.toMatch(/\son[a-z]+=/);
    expect(html).not.toMatch(/\sstyle=/);
  });

  it('loads its one stylesheet from the API origin', () => {
    expect(render()).toContain('<link rel="stylesheet" href="/auth/login.css">');
  });
});

describe('authPageContentSecurityPolicy', () => {
  const policy = authPageContentSecurityPolicy([REDIRECT.slice(0, -1), 'https://admin.example']);
  const directives = new Map(
    policy.split('; ').map((directive) => {
      const [name = '', ...sources] = directive.split(' ');
      return [name, sources];
    }),
  );

  it('denies everything by default and allows only the own stylesheet', () => {
    expect(directives.get('default-src')).toEqual(["'none'"]);
    expect(directives.get('style-src')).toEqual(["'self'"]);
  });

  it('lets the form post to the API and be redirected to the client origins only', () => {
    expect(directives.get('form-action')).toEqual([
      "'self'",
      'http://127.0.0.1:5173',
      'https://admin.example',
    ]);
  });

  it('forbids framing and a base URL, and contains no wildcard', () => {
    expect(directives.get('frame-ancestors')).toEqual(["'none'"]);
    expect(directives.get('base-uri')).toEqual(["'none'"]);
    expect(policy).not.toContain('*');
    expect(policy).not.toContain('unsafe-inline');
  });
});

describe('AUTH_STYLESHEET', () => {
  const lightBlock = /@media \(prefers-color-scheme:light\)\{:root\{([^}]*)\}\}/.exec(
    AUTH_STYLESHEET,
  )?.[1];
  const darkBlock = /^:root\{([^}]*)\}/.exec(AUTH_STYLESHEET)?.[1];

  function propertiesOf(block: string | undefined): Map<string, string> {
    return new Map(
      [...(block ?? '').matchAll(/--([a-z-]+):(#[0-9A-Fa-f]{6});/g)].map((match) => [
        match[1] ?? '',
        match[2] ?? '',
      ]),
    );
  }

  it('is dark by default and light only under prefers-color-scheme, without a script', () => {
    expect(darkBlock).toContain('color-scheme:dark');
    expect(lightBlock).toContain('color-scheme:light');
    expect(AUTH_STYLESHEET).not.toContain('data-theme');
  });

  it('defines every custom property in both themes, and the light values differ from the dark ones', () => {
    const dark = propertiesOf(darkBlock);
    const light = propertiesOf(lightBlock);

    expect(dark.size).toBeGreaterThan(10);
    expect([...light.keys()]).toEqual([...dark.keys()]);
    expect(light.get('bg-page')).toBe('#E6E4DD');
    expect(light.get('text-primary')).toBe('#1A1D22');
    expect(dark.get('bg-page')).toBe('#0B0D10');
  });

  it('has no gradient, no remote URL and no import', () => {
    expect(AUTH_STYLESHEET).not.toMatch(/gradient|url\(|@import/);
  });
});
