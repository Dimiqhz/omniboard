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

const FIELD_EXPECTATIONS: Readonly<
  Record<'login' | 'register', readonly { name: string; label: string; placeholder: string }[]>
> = {
  login: [
    { name: 'email', label: 'Email', placeholder: 'name@company.ru' },
    { name: 'password', label: 'Пароль', placeholder: 'Не меньше 12 символов' },
  ],
  register: [
    { name: 'displayName', label: 'Ваше имя', placeholder: 'Анна Смирнова' },
    { name: 'organizationName', label: 'Название организации', placeholder: 'Вектор Софт' },
    { name: 'email', label: 'Email', placeholder: 'name@company.ru' },
    { name: 'password', label: 'Пароль', placeholder: 'Не меньше 12 символов' },
  ],
};

function relativeLuminance(hex: string): number {
  const channels = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const [red = 0, green = 0, blue = 0] = channels;
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrastRatio(foreground: string, background: string): number {
  const [lighter = 0, darker = 0] = [
    relativeLuminance(foreground),
    relativeLuminance(background),
  ].sort((first, second) => second - first);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('renderAuthPage', () => {
  it('gives every text field of the sign-in and registration forms a placeholder and keeps its label', () => {
    for (const kind of ['login', 'register'] as const) {
      const html = render({ kind });
      const inputs = [...html.matchAll(/<input [^>]*name="([A-Za-z]+)"[^>]*>/g)];

      for (const { name, label, placeholder } of FIELD_EXPECTATIONS[kind]) {
        const input = inputs.find((match) => match[1] === name)?.[0];

        expect(input, `${kind}: input ${name}`).toContain(` placeholder="${placeholder}"`);
        expect(html, `${kind}: label ${name}`).toContain(`<label>${label}`);
      }
    }
  });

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

  it('styles placeholders with the muted text at 4.5:1 or more on the field background in both themes', () => {
    expect(AUTH_STYLESHEET).toContain('input::placeholder{color:var(--text-muted);opacity:1}');

    for (const block of [darkBlock, lightBlock]) {
      const properties = propertiesOf(block);
      const mutedText = properties.get('text-muted') ?? '';
      const fieldBackground = properties.get('bg-base') ?? '';

      expect(contrastRatio(mutedText, fieldBackground)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('has no gradient, no remote URL and no import', () => {
    expect(AUTH_STYLESHEET).not.toMatch(/gradient|url\(|@import/);
  });
});
