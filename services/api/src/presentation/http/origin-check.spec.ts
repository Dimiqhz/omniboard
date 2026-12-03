import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import type { AppConfig } from '../../infrastructure/config/app-config.js';
import { OriginGuard, OriginPolicy, isOriginAllowed } from './origin-check.js';

const API = 'https://api.omniboard.example';
const WORKSPACE = 'https://omniboard.example';
const ADMIN = 'https://admin.omniboard.example';
const CONFIG = { apiPublicOrigin: API, authAllowedOrigins: [WORKSPACE, ADMIN] };

describe('isOriginAllowed', () => {
  it('lets a form be posted from the API origin only', () => {
    expect(isOriginAllowed('form', API, CONFIG)).toBe(true);
    expect(isOriginAllowed('form', WORKSPACE, CONFIG)).toBe(false);
  });

  it('lets the cookie endpoints be called from the API and from every client origin', () => {
    for (const origin of [API, WORKSPACE, ADMIN]) {
      expect(isOriginAllowed('cookie', origin, CONFIG)).toBe(true);
    }
  });

  it.each([
    ['a foreign origin', 'https://evil.example'],
    ['the literal null of a sandboxed or redirected request', 'null'],
    ['an allowed origin with a trailing slash', `${WORKSPACE}/`],
    ['an allowed host on another scheme', 'http://omniboard.example'],
    ['a suffix of an allowed host', 'https://omniboard.example.evil.example'],
    ['the empty string', ''],
  ])('refuses %s on both kinds', (_name, origin) => {
    expect(isOriginAllowed('form', origin, CONFIG)).toBe(false);
    expect(isOriginAllowed('cookie', origin, CONFIG)).toBe(false);
  });

  it('refuses a missing Origin on both kinds', () => {
    expect(isOriginAllowed('form', undefined, CONFIG)).toBe(false);
    expect(isOriginAllowed('cookie', undefined, CONFIG)).toBe(false);
  });
});

describe('OriginGuard', () => {
  class FormRoute {
    @OriginPolicy('form')
    submit(): void {}

    open(): void {}
  }

  function handlerOf(name: keyof FormRoute): () => void {
    const descriptor = Object.getOwnPropertyDescriptor(FormRoute.prototype, name);
    if (typeof descriptor?.value !== 'function') {
      throw new Error(`FormRoute.${name} is not a method`);
    }
    return descriptor.value as () => void;
  }

  function contextFor(handler: () => void, origin: string | undefined): ExecutionContext {
    return {
      getHandler: () => handler,
      getClass: () => FormRoute,
      switchToHttp: () => ({ getRequest: () => ({ headers: { origin } }) }),
    } as unknown as ExecutionContext;
  }

  const guard = new OriginGuard(new Reflector(), CONFIG as unknown as AppConfig);

  it('passes a route without an origin policy whatever the Origin is', () => {
    expect(guard.canActivate(contextFor(handlerOf('open'), undefined))).toBe(true);
  });

  it('passes a form from the API origin', () => {
    expect(guard.canActivate(contextFor(handlerOf('submit'), API))).toBe(true);
  });

  it('refuses a form with a client origin and one without an Origin as Forbidden', () => {
    expect(() => guard.canActivate(contextFor(handlerOf('submit'), WORKSPACE))).toThrow(
      ForbiddenError,
    );
    expect(() => guard.canActivate(contextFor(handlerOf('submit'), undefined))).toThrow(
      ForbiddenError,
    );
  });
});
