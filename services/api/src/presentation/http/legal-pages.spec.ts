import { describe, expect, it } from 'vitest';
import { renderLegalPage } from './legal-pages.js';

const REDIRECT = 'http://127.0.0.1:5173/';

describe('renderLegalPage', () => {
  it('shows the policy as a draft with the prototype headings', () => {
    const html = renderLegalPage('policy', REDIRECT);

    expect(html).toContain('<h1>Политика обработки данных</h1>');
    expect(html).toContain('Черновик. Окончательный текст утверждает юрист.');
    expect(html).toContain('<time datetime="2026-11-28">28 ноября 2026</time>');
    for (const heading of ['Оператор', 'Какие данные собираем', 'Как долго', 'Ваши права']) {
      expect(html).toContain(`<h2>${heading}</h2>`);
    }
  });

  it('shows the consent as a draft with the prototype headings', () => {
    const html = renderLegalPage('consent', REDIRECT);

    expect(html).toContain('<h1>Согласие на обработку персональных данных</h1>');
    expect(html).toContain('Черновик. Окончательный текст утверждает юрист.');
    expect(html).toContain('<h2>Срок и отзыв</h2>');
  });

  it('keeps every [нужно: …] value as a marked placeholder, never as final text', () => {
    for (const kind of ['policy', 'consent'] as const) {
      const html = renderLegalPage(kind, REDIRECT);
      const bare = html.replace(/<span class="need">\[нужно:[^\]<]*\]<\/span>/g, '');

      expect(html).toContain('<span class="need">[нужно: ');
      expect(bare).not.toContain('[нужно:');
    }
  });

  it('links the two documents to each other and back to the sign-in, with the redirect kept', () => {
    const redirect = encodeURIComponent(REDIRECT);

    expect(renderLegalPage('policy', REDIRECT)).toContain(
      `href="/auth/consent?redirect=${redirect}"`,
    );
    expect(renderLegalPage('consent', REDIRECT)).toContain(
      `href="/auth/policy?redirect=${redirect}"`,
    );
    expect(renderLegalPage('policy', REDIRECT)).toContain(
      `href="/auth/login?redirect=${redirect}"`,
    );
  });

  it('encodes a hostile redirect, so no markup of the input reaches the page', () => {
    const html = renderLegalPage('policy', `${REDIRECT}"><script>alert(1)</script>`);

    expect(html).not.toContain('<script');
    expect(html).toContain('%22%3E%3Cscript%3E');
  });

  it('has no script, inline style or event handler', () => {
    const html = renderLegalPage('consent', REDIRECT);

    expect(html).not.toContain('<script');
    expect(html).not.toContain('<style');
    expect(html).not.toMatch(/\son[a-z]+=/);
    expect(html).not.toMatch(/\sstyle=/);
  });
});
