import { describe, expect, it } from 'vitest';
import { escapeHtml } from './html-escape.js';

describe('escapeHtml', () => {
  it('encodes the five characters that open or close a tag, attribute or entity', () => {
    expect(escapeHtml(`<a href="x" onclick='y'>&</a>`)).toBe(
      '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;',
    );
  });

  it('encodes an ampersand once, so an entity in the input is shown, not interpreted', () => {
    expect(escapeHtml('&lt;')).toBe('&amp;lt;');
  });

  it('leaves Cyrillic text and the empty string unchanged', () => {
    expect(escapeHtml('Анна Соколова')).toBe('Анна Соколова');
    expect(escapeHtml('')).toBe('');
  });
});
