import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host.js';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import type {
  AccessTokenClaims,
  AccessTokenVerifier,
} from '../../application/auth/access-token-verifier.port.js';
import { InvalidSessionError } from '../../domain/errors/invalid-session.error.js';
import { AccessTokenGuard } from './access-token.guard.js';
import type { AuthenticatedRequest } from './current-principal.decorator.js';
import { Public } from './public.decorator.js';

const USER_ID = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const GENUINE_TOKEN = 'genuine.jwt.value';

class RecordingVerifier implements AccessTokenVerifier {
  readonly verified: string[] = [];

  verify(token: string): Promise<AccessTokenClaims | null> {
    this.verified.push(token);
    return Promise.resolve(
      token === GENUINE_TOKEN ? { userId: USER_ID, expiresAt: new Date(0) } : null,
    );
  }
}

class PrivateRoutes {}

@Public()
class PublicRoutes {}

function contextOf(routes: new () => object, authorization?: string) {
  const request: Partial<AuthenticatedRequest> = {
    headers: authorization === undefined ? {} : { authorization },
  };
  return { request, context: new ExecutionContextHost([request], routes, () => undefined) };
}

function setup(): { guard: AccessTokenGuard; verifier: RecordingVerifier } {
  const verifier = new RecordingVerifier();
  return { guard: new AccessTokenGuard(new Reflector(), verifier), verifier };
}

describe('AccessTokenGuard', () => {
  it('lets a public route through without looking at the token', async () => {
    const { guard, verifier } = setup();
    const { context, request } = contextOf(PublicRoutes, 'Bearer anything');

    await expect(guard.canActivate(context)).resolves.toBe(true);

    expect(verifier.verified).toEqual([]);
    expect(request.principal).toBeUndefined();
  });

  it('sets the principal from a genuine token on a private route', async () => {
    const { guard } = setup();
    const { context, request } = contextOf(PrivateRoutes, `Bearer ${GENUINE_TOKEN}`);

    await expect(guard.canActivate(context)).resolves.toBe(true);

    expect(request.principal).toEqual({ userId: USER_ID });
  });

  it('accepts the scheme name in any case', async () => {
    const { guard } = setup();
    const { context } = contextOf(PrivateRoutes, `bearer ${GENUINE_TOKEN}`);

    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it('refuses a route with no Authorization header, deny by default', async () => {
    const { guard, verifier } = setup();
    const { context, request } = contextOf(PrivateRoutes);

    await expect(guard.canActivate(context)).rejects.toThrow(InvalidSessionError);

    expect(verifier.verified).toEqual([]);
    expect(request.principal).toBeUndefined();
  });

  it.each([
    ['another scheme', `Basic ${GENUINE_TOKEN}`],
    ['no scheme', GENUINE_TOKEN],
    ['an empty token', 'Bearer '],
    ['two tokens', `Bearer ${GENUINE_TOKEN} extra`],
    ['characters outside the token alphabet', 'Bearer a"b'],
  ])('refuses %s without asking the verifier', async (_name, header) => {
    const { guard, verifier } = setup();
    const { context } = contextOf(PrivateRoutes, header);

    await expect(guard.canActivate(context)).rejects.toThrow(InvalidSessionError);

    expect(verifier.verified).toEqual([]);
  });

  it('refuses a token the verifier rejects and sets no principal', async () => {
    const { guard } = setup();
    const { context, request } = contextOf(PrivateRoutes, 'Bearer forged.jwt.value');

    await expect(guard.canActivate(context)).rejects.toThrow(InvalidSessionError);

    expect(request.principal).toBeUndefined();
  });

  it('propagates a verifier failure instead of letting the request through', async () => {
    const guard = new AccessTokenGuard(new Reflector(), {
      verify: () => Promise.reject(new Error('verifier down')),
    });
    const { context } = contextOf(PrivateRoutes, `Bearer ${GENUINE_TOKEN}`);

    await expect(guard.canActivate(context)).rejects.toThrow('verifier down');
  });
});
