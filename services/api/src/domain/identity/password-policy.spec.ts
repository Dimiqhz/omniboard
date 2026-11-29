import { describe, expect, it } from 'vitest';
import { InvalidPasswordError } from '../errors/invalid-password.error.js';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  assertPasswordAcceptable,
} from './password-policy.js';

describe('assertPasswordAcceptable', () => {
  it.each([PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH])('accepts %i characters', (length) => {
    expect(() => {
      assertPasswordAcceptable('a'.repeat(length));
    }).not.toThrow();
  });

  it.each([0, PASSWORD_MIN_LENGTH - 1, PASSWORD_MAX_LENGTH + 1])(
    'rejects %i characters',
    (length) => {
      expect(() => {
        assertPasswordAcceptable('a'.repeat(length));
      }).toThrow(InvalidPasswordError);
    },
  );

  it('counts spaces: twelve spaces are a password of twelve characters', () => {
    expect(() => {
      assertPasswordAcceptable(' '.repeat(PASSWORD_MIN_LENGTH));
    }).not.toThrow();
  });

  it('does not put the rejected password into the error message', () => {
    let message = '';
    try {
      assertPasswordAcceptable('hunter2');
    } catch (error) {
      message = error instanceof Error ? error.message : '';
    }

    expect(message).not.toBe('');
    expect(message).not.toContain('hunter2');
  });
});
