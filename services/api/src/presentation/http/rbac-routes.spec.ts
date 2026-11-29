import { PATH_METADATA, METHOD_METADATA } from '@nestjs/common/constants.js';
import type { Permission } from '@omniboard/contracts';
import { describe, expect, it } from 'vitest';
import { AuthController } from './auth.controller.js';
import { BoardsController } from './boards.controller.js';
import { CardsController } from './cards.controller.js';
import { ColumnsController } from './columns.controller.js';
import { HealthController } from './health.controller.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';
import { REQUIRED_PERMISSION_KEY } from './require-permission.decorator.js';

type ControllerClass = abstract new (...args: never[]) => object;

/** Every route handler of a controller, that is, each method with route metadata. */
function routeHandlers(controller: ControllerClass): Map<string, () => unknown> {
  const handlers = new Map<string, () => unknown>();
  for (const name of Object.getOwnPropertyNames(controller.prototype)) {
    if (name === 'constructor') continue;
    const descriptor = Object.getOwnPropertyDescriptor(controller.prototype, name);
    const handler: unknown = descriptor?.value;
    if (typeof handler === 'function' && Reflect.hasMetadata(PATH_METADATA, handler)) {
      handlers.set(name, handler as () => unknown);
    }
  }
  return handlers;
}

function permissionOf(handler: () => unknown): unknown {
  return Reflect.getMetadata(REQUIRED_PERMISSION_KEY, handler);
}

const EXPECTED_PERMISSIONS: Readonly<
  Record<string, { controller: ControllerClass; routes: Readonly<Record<string, Permission>> }>
> = {
  boards: {
    controller: BoardsController,
    routes: {
      createBoard: 'board:manage',
      getBoard: 'board:read',
      renameBoard: 'board:manage',
      deleteBoard: 'board:manage',
    },
  },
  columns: {
    controller: ColumnsController,
    routes: {
      createColumn: 'board:manage',
      updateColumn: 'board:manage',
      deleteColumn: 'board:manage',
    },
  },
  cards: {
    controller: CardsController,
    routes: {
      createCard: 'card:write',
      getCard: 'board:read',
      updateCard: 'card:write',
      deleteCard: 'card:write',
      moveCard: 'card:write',
      getCardHistory: 'board:read',
    },
  },
};

const PUBLIC_AUTH_ROUTES = [
  'getStylesheet',
  'showLogin',
  'showRegister',
  'submitLogin',
  'submitRegister',
  'refresh',
  'logout',
];
const AUTHENTICATED_ONLY_AUTH_ROUTES = ['logoutAll', 'getCurrentUser'];

describe('route protection of the controllers', () => {
  for (const [name, { controller, routes }] of Object.entries(EXPECTED_PERMISSIONS)) {
    describe(`${name} controller`, () => {
      it('has no route outside the permission table', () => {
        expect([...routeHandlers(controller).keys()].sort()).toEqual(Object.keys(routes).sort());
      });

      it.each(Object.entries(routes))('%s requires %s', (route, permission) => {
        const handler = routeHandlers(controller).get(route);
        expect(handler).toBeDefined();
        expect(permissionOf(handler as () => unknown)).toBe(permission);
      });

      it('has no public route', () => {
        for (const handler of routeHandlers(controller).values()) {
          expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
        }
        expect(Reflect.getMetadata(IS_PUBLIC_KEY, controller)).toBeUndefined();
      });
    });
  }

  describe('auth controller', () => {
    it('lists every route as public or as authenticated-only, so a new route is a decision', () => {
      expect([...routeHandlers(AuthController).keys()].sort()).toEqual(
        [...PUBLIC_AUTH_ROUTES, ...AUTHENTICATED_ONLY_AUTH_ROUTES].sort(),
      );
    });

    it.each(PUBLIC_AUTH_ROUTES)('marks %s @Public()', (route) => {
      const handler = routeHandlers(AuthController).get(route);
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler as () => unknown)).toBe(true);
    });

    it.each(AUTHENTICATED_ONLY_AUTH_ROUTES)('keeps %s behind the access token', (route) => {
      const handler = routeHandlers(AuthController).get(route);
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler as () => unknown)).toBeUndefined();
      expect(permissionOf(handler as () => unknown)).toBeUndefined();
    });
  });

  it('marks the health controller @Public()', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, HealthController)).toBe(true);
  });

  it('reads a route method from Nest metadata, not by name alone', () => {
    const handler = routeHandlers(BoardsController).get('getBoard');
    expect(Reflect.getMetadata(METHOD_METADATA, handler as () => unknown)).toBeDefined();
  });
});
