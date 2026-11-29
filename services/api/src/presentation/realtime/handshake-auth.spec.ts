import type { QueryBus } from '@nestjs/cqrs';
import { Logger } from '@nestjs/common';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { AccessTokenVerifier } from '../../application/auth/access-token-verifier.port.js';
import { InvalidSessionError } from '../../domain/errors/invalid-session.error.js';
import { createHandshakeMiddleware, type HandshakeSocket } from './handshake-auth.js';
import { MAX_HANDSHAKE_TOKEN_LENGTH } from './realtime-limits.js';

const userId = '5a7c2e91-3d48-4f06-a1b7-2e9c8d40f163';
const expiresAt = new Date('2026-11-27T10:15:00.000Z');

function socketWith(auth: Record<string, unknown>): HandshakeSocket {
  return { handshake: { auth }, data: { userId: '', displayName: '', tokenExpiresAtMs: 0 } };
}

function setUp(options: { claims?: boolean; userExists?: boolean } = {}) {
  const verify = vi.fn((token: string) =>
    Promise.resolve(options.claims === false || token !== 'good' ? null : { userId, expiresAt }),
  );
  const accessTokens: AccessTokenVerifier = { verify };
  const execute = vi.fn(() =>
    options.userExists === false
      ? Promise.reject(new InvalidSessionError('User no longer exists.'))
      : Promise.resolve({ id: userId, email: 'anna@example.com', displayName: 'Анна Соколова' }),
  );
  const queries: Pick<QueryBus, 'execute'> = { execute };
  const middleware = createHandshakeMiddleware(accessTokens, queries);
  return { middleware, verify, execute };
}

describe('handshake middleware', () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  it('lets a genuine token in and stores who the connection is', async () => {
    const { middleware } = setUp();
    const socket = socketWith({ token: 'good' });
    const next = vi.fn();

    await middleware(socket, next);

    expect(next).toHaveBeenCalledExactlyOnceWith();
    expect(socket.data).toEqual({
      userId,
      displayName: 'Анна Соколова',
      tokenExpiresAtMs: expiresAt.getTime(),
    });
  });

  it.each([
    ['no token', {}],
    ['an empty token', { token: '' }],
    ['a token that is not a string', { token: { $ne: null } }],
    ['a number', { token: 42 }],
    ['an oversized token', { token: 'a'.repeat(MAX_HANDSHAKE_TOKEN_LENGTH + 1) }],
  ])('refuses %s without asking the verifier', async (_label, auth) => {
    const { middleware, verify } = setUp();
    const next = vi.fn();

    await middleware(socketWith(auth), next);

    expect(next).toHaveBeenCalledOnce();
    expect(next.mock.calls[0]?.[0]).toEqual(new Error('unauthorized'));
    expect(verify).not.toHaveBeenCalled();
  });

  it('refuses a token the verifier does not accept', async () => {
    const { middleware, execute } = setUp();
    const next = vi.fn();

    await middleware(socketWith({ token: 'forged' }), next);

    expect(next.mock.calls[0]?.[0]).toEqual(new Error('unauthorized'));
    expect(execute).not.toHaveBeenCalled();
  });

  it('refuses a genuine token of a user that no longer exists, with the same message', async () => {
    const { middleware } = setUp({ userExists: false });
    const socket = socketWith({ token: 'good' });
    const next = vi.fn();

    await middleware(socket, next);

    expect(next.mock.calls[0]?.[0]).toEqual(new Error('unauthorized'));
    expect(socket.data.userId).toBe('');
  });

  it('does not read the token from anywhere but auth', async () => {
    const { middleware, verify } = setUp();
    const handshake = { auth: {}, query: { token: 'good' } };
    const socket: HandshakeSocket = {
      handshake,
      data: { userId: '', displayName: '', tokenExpiresAtMs: 0 },
    };
    const next = vi.fn();

    await middleware(socket, next);

    expect(verify).not.toHaveBeenCalled();
    expect(next.mock.calls[0]?.[0]).toEqual(new Error('unauthorized'));
  });
});
