import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createSeededRandom } from '../demo/seeded-random.js';
import { isValidGithubSignature, isValidGitlabToken } from './webhook-signature.js';

const SECRET = 'webhook-secret-of-sufficient-length';
const BODY = Buffer.from('{"action":"completed","workflow_run":{"id":1}}');

function sign(secret: string, body: Buffer): string {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

describe('isValidGithubSignature', () => {
  it('accepts the HMAC-SHA256 of the raw body under the secret', () => {
    expect(isValidGithubSignature(SECRET, BODY, sign(SECRET, BODY))).toBe(true);
  });

  it('accepts a signature of an empty body', () => {
    const empty = Buffer.alloc(0);
    expect(isValidGithubSignature(SECRET, empty, sign(SECRET, empty))).toBe(true);
  });

  it.each([
    ['a missing header', undefined],
    ['an empty header', ''],
    ['the prefix alone', 'sha256='],
    ['a signature without the prefix', sign(SECRET, BODY).slice('sha256='.length)],
    ['another algorithm', sign(SECRET, BODY).replace('sha256=', 'sha1=')],
    ['a signature under another secret', sign('another-secret-of-sufficient-length', BODY)],
    ['a signature of another body', sign(SECRET, Buffer.from('{}'))],
    ['a signature with a trailing space', `${sign(SECRET, BODY)} `],
    ['an upper-case hex signature', sign(SECRET, BODY).toUpperCase().replace('SHA256=', 'sha256=')],
    ['a signature one character short', sign(SECRET, BODY).slice(0, -1)],
    ['a signature one character long', `${sign(SECRET, BODY)}0`],
  ])('refuses %s', (_label, header) => {
    expect(isValidGithubSignature(SECRET, BODY, header)).toBe(false);
  });

  it('refuses the signature of the parsed-and-reserialized body when the bytes differ', () => {
    const pretty = Buffer.from('{ "action": "completed" }');
    const compact = Buffer.from('{"action":"completed"}');
    expect(isValidGithubSignature(SECRET, pretty, sign(SECRET, compact))).toBe(false);
  });

  it('never accepts a signature that differs in a single byte (property, every position and a seeded set of values)', () => {
    const valid = sign(SECRET, BODY);
    const random = createSeededRandom(20_261_201);
    for (let position = 0; position < valid.length; position += 1) {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const replacement = String.fromCharCode(random.int(0x20, 0x7e));
        if (replacement === valid.charAt(position)) continue;
        const forged = valid.slice(0, position) + replacement + valid.slice(position + 1);
        expect(isValidGithubSignature(SECRET, BODY, forged)).toBe(false);
      }
    }
  });

  it('never accepts a body that differs in a single byte from the signed one', () => {
    const valid = sign(SECRET, BODY);
    for (let position = 0; position < BODY.length; position += 1) {
      const altered = Buffer.from(BODY);
      altered[position] = (altered[position] ?? 0) ^ 0x01;
      expect(isValidGithubSignature(SECRET, altered, valid)).toBe(false);
    }
  });

  it('does not throw on arbitrary input (property)', () => {
    const random = createSeededRandom(99);
    for (let run = 0; run < 2000; run += 1) {
      const header = Array.from({ length: random.int(0, 90) }, () =>
        String.fromCodePoint(random.int(0, 0x2fff)),
      ).join('');
      const body = Buffer.from(Array.from({ length: random.int(0, 64) }, () => random.int(0, 255)));
      expect(isValidGithubSignature(SECRET, body, header)).toBe(false);
    }
  });
});

describe('isValidGitlabToken', () => {
  it('accepts the configured token', () => {
    expect(isValidGitlabToken(SECRET, SECRET)).toBe(true);
  });

  it.each([
    ['a missing header', undefined],
    ['an empty header', ''],
    ['a prefix of the token', SECRET.slice(0, -1)],
    ['the token with a suffix', `${SECRET}x`],
    ['the token in upper case', SECRET.toUpperCase()],
    ['a longer unrelated value', 'y'.repeat(5000)],
  ])('refuses %s', (_label, header) => {
    expect(isValidGitlabToken(SECRET, header)).toBe(false);
  });

  it('never accepts a token that differs in a single byte (property)', () => {
    const random = createSeededRandom(5);
    for (let position = 0; position < SECRET.length; position += 1) {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const replacement = String.fromCharCode(random.int(0x20, 0x7e));
        if (replacement === SECRET.charAt(position)) continue;
        const forged = SECRET.slice(0, position) + replacement + SECRET.slice(position + 1);
        expect(isValidGitlabToken(SECRET, forged)).toBe(false);
      }
    }
  });
});
