import { describe, expect, it } from 'vitest';
import { parseRedirectTarget } from './redirect-target.js';

const WORKSPACE = 'http://127.0.0.1:5173';
const ADMIN = 'https://admin.omniboard.example';
const ALLOWED = [WORKSPACE, ADMIN];

describe('parseRedirectTarget', () => {
  it('accepts an allowed origin and returns the normalised URL', () => {
    expect(parseRedirectTarget(WORKSPACE, ALLOWED)).toBe(`${WORKSPACE}/`);
  });

  it('keeps the path, query and fragment of an allowed origin', () => {
    expect(parseRedirectTarget(`${ADMIN}/users?tab=roles#top`, ALLOWED)).toBe(
      `${ADMIN}/users?tab=roles#top`,
    );
  });

  it.each([
    ['another host', 'https://evil.example'],
    ['a protocol-relative URL', '//evil.example'],
    ['userinfo that names an allowed origin', 'http://127.0.0.1:5173@evil.example'],
    ['userinfo before an allowed host', 'http://user:pass@127.0.0.1:5173/'],
    ['a javascript: URL', 'javascript:alert(1)'],
    ['a data: URL', 'data:text/html,<script>alert(1)</script>'],
    ['a suffix attack on the host', 'http://127.0.0.1:5173.evil.example'],
    ['a backslash path', '/\\evil.example'],
    ['a relative path', '/boards'],
    ['the right host on another port', 'http://127.0.0.1:5174'],
    ['the right host on another scheme', 'https://127.0.0.1:5173'],
    ['a tab inside the scheme', 'ht\ttp://evil.example'],
    ['the empty string', ''],
    ['whitespace only', '   '],
  ])('rejects %s', (_name, raw) => {
    expect(parseRedirectTarget(raw, ALLOWED)).toBeNull();
  });

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['an array (repeated query parameter)', [WORKSPACE, 'https://evil.example']],
    ['an object', { href: WORKSPACE }],
    ['a number', 5173],
  ])('rejects %s', (_name, raw) => {
    expect(parseRedirectTarget(raw, ALLOWED)).toBeNull();
  });

  it('rejects a URL longer than the bound even on an allowed origin', () => {
    expect(parseRedirectTarget(`${WORKSPACE}/${'a'.repeat(2048)}`, ALLOWED)).toBeNull();
  });

  it('rejects everything when no origin is allowed', () => {
    expect(parseRedirectTarget(WORKSPACE, [])).toBeNull();
  });

  it('compares the parsed origin, so an uppercase host and a default port still match', () => {
    expect(parseRedirectTarget('HTTPS://ADMIN.OMNIBOARD.EXAMPLE:443/x', ALLOWED)).toBe(
      `${ADMIN}/x`,
    );
  });
});
