import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { Test } from '@nestjs/testing';
import type { Response } from 'express';
import { describe, expect, it } from 'vitest';
import { APP_CONFIG } from '../../infrastructure/config/app-config.js';
import { AuthController } from './auth.controller.js';
import { RateLimitGuard } from './rate-limit.guard.js';

const CLIENT_ORIGIN = 'http://127.0.0.1:5173';

type ShowPage = (controller: AuthController, response: Response) => void;

const PAGES: readonly (readonly [string, ShowPage])[] = [
  [
    'sign-in page',
    (controller, response) => {
      controller.showLogin(CLIENT_ORIGIN, response);
    },
  ],
  [
    'registration page',
    (controller, response) => {
      controller.showRegister(CLIENT_ORIGIN, response);
    },
  ],
  [
    'policy page',
    (controller, response) => {
      controller.showPolicy(CLIENT_ORIGIN, response);
    },
  ],
  [
    'consent page',
    (controller, response) => {
      controller.showConsent(CLIENT_ORIGIN, response);
    },
  ],
];

async function createController(): Promise<AuthController> {
  const module = await Test.createTestingModule({
    controllers: [AuthController],
    providers: [
      { provide: CommandBus, useValue: {} },
      { provide: QueryBus, useValue: {} },
      { provide: RateLimitGuard, useValue: {} },
      { provide: APP_CONFIG, useValue: { authAllowedOrigins: [CLIENT_ORIGIN] } },
    ],
  }).compile();
  return module.get(AuthController);
}

function recordHeaders(): { readonly response: Response; readonly headers: Map<string, string> } {
  const headers = new Map<string, string>();
  const response = {
    status: () => response,
    setHeader: (name: string, value: string) => headers.set(name.toLowerCase(), value),
    type: () => response,
    send: () => response,
  };
  return { response: response as unknown as Response, headers };
}

describe('HTML pages of the auth controller', () => {
  it.each(PAGES)(
    'serves the %s with Referrer-Policy same-origin, never no-referrer',
    async (_name, show) => {
      const controller = await createController();
      const { response, headers } = recordHeaders();

      show(controller, response);

      expect(headers.get('referrer-policy')).toBe('same-origin');
    },
  );
});
