import { describe, expect, it } from 'vitest';
import {
  readRefreshCookie,
  serializeClearedRefreshCookie,
  serializeRefreshCookie,
} from './auth-cookie.js';

const TOKEN = '3f2a9c1e-0b7d-4c55-9d1e-6a8b2f4c7d10.AbC-_123xyz';

describe('serializeRefreshCookie', () => {
  it('sets HttpOnly, Secure, SameSite=Strict, Path=/auth and a 30-day Max-Age', () => {
    const attributes = serializeRefreshCookie(TOKEN).split('; ');

    expect(attributes[0]).toBe(`ob_refresh=${TOKEN}`);
    expect(attributes).toEqual(
      expect.arrayContaining([
        'Max-Age=2592000',
        'Path=/auth',
        'HttpOnly',
        'Secure',
        'SameSite=Strict',
      ]),
    );
  });

  it.each([
    ['a semicolon that would add an attribute', 'abc; Domain=evil.example'],
    ['a newline that would split the header', 'abc\r\nSet-Cookie: x=1'],
    ['a space', 'abc def'],
    ['the empty string', ''],
  ])('refuses a value with %s', (_name, value) => {
    expect(() => serializeRefreshCookie(value)).toThrow(TypeError);
  });
});

describe('serializeClearedRefreshCookie', () => {
  it('empties the cookie with Max-Age=0 and the same Path and flags', () => {
    expect(serializeClearedRefreshCookie().split('; ')).toEqual([
      'ob_refresh=',
      'Max-Age=0',
      'Path=/auth',
      'HttpOnly',
      'Secure',
      'SameSite=Strict',
    ]);
  });
});

describe('readRefreshCookie', () => {
  it('reads the token among other cookies', () => {
    expect(readRefreshCookie(`theme=dark; ob_refresh=${TOKEN}; lang=ru`)).toBe(TOKEN);
  });

  it('takes the first cookie of that name', () => {
    expect(readRefreshCookie('ob_refresh=first; ob_refresh=second')).toBe('first');
  });

  it('does not match a cookie whose name only ends with the cookie name', () => {
    expect(readRefreshCookie('x_ob_refresh=forged')).toBeUndefined();
  });

  it.each([
    ['no header', undefined],
    ['an empty header', ''],
    ['an empty value', 'ob_refresh='],
    ['a pair without a separator', 'ob_refresh'],
  ])('returns undefined for %s', (_name, header) => {
    expect(readRefreshCookie(header)).toBeUndefined();
  });
});
