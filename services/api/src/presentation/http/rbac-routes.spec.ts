import { PATH_METADATA, METHOD_METADATA } from '@nestjs/common/constants.js';
import type { Permission } from '@omniboard/contracts';
import { describe, expect, it } from 'vitest';
import { AnalyticsController } from './analytics.controller.js';
import { AuthController } from './auth.controller.js';
import { BillingController } from './billing.controller.js';
import { BoardsController } from './boards.controller.js';
import { CanvasesController } from './canvases.controller.js';
import { CardsController } from './cards.controller.js';
import { CiController } from './ci.controller.js';
import { CiWebhooksController } from './ci-webhooks.controller.js';
import { ColumnsController } from './columns.controller.js';
import { HealthController } from './health.controller.js';
import { InvitationsController } from './invitations.controller.js';
import { MembersController } from './members.controller.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';
import { REQUIRED_PERMISSION_KEY } from './require-permission.decorator.js';
import { RolesController } from './roles.controller.js';

type ControllerClass = abstract new (...args: never[]) => object;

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
      createBoard: 'board:create',
      getBoard: 'board:view',
      renameBoard: 'board:update',
      deleteBoard: 'board:delete',
    },
  },
  columns: {
    controller: ColumnsController,
    routes: {
      createColumn: 'board:create',
      updateColumn: 'board:update',
      deleteColumn: 'board:delete',
    },
  },
  cards: {
    controller: CardsController,
    routes: {
      createCard: 'board:update',
      getCard: 'board:view',
      updateCard: 'board:update',
      deleteCard: 'board:update',
      moveCard: 'board:update',
      getCardHistory: 'board:view',
    },
  },
  billing: {
    controller: BillingController,
    routes: {
      getBilling: 'billing:view',
      quotePlanChange: 'billing:view',
      changePlan: 'billing:update',
      listInvoices: 'billing:view',
    },
  },
  analytics: {
    controller: AnalyticsController,
    routes: {
      getFlow: 'projects:view',
    },
  },
  ci: {
    controller: CiController,
    routes: {
      getConnection: 'ci:view',
      putConnection: 'ci:update',
      deleteConnection: 'ci:delete',
      listPipelines: 'ci:view',
    },
  },
  members: {
    controller: MembersController,
    routes: {
      listMembers: 'users:view',
      changeRole: 'users:update',
      removeMember: 'users:delete',
    },
  },
  roles: {
    controller: RolesController,
    routes: {
      listRoles: 'users:view',
      isNameAvailable: 'users:view',
      createRole: 'users:create',
      updateRole: 'users:update',
      deleteRole: 'users:delete',
    },
  },
  canvases: {
    controller: CanvasesController,
    routes: {
      createCanvas: 'canvas:update',
      listCanvases: 'canvas:view',
      getCanvas: 'canvas:view',
      saveVersion: 'canvas:update',
      listVersions: 'canvas:view',
      restoreVersion: 'canvas:update',
    },
  },
};

const PUBLIC_AUTH_ROUTES = [
  'getStylesheet',
  'showLogin',
  'showRegister',
  'showPolicy',
  'showConsent',
  'submitLogin',
  'submitRegister',
  'refresh',
  'logout',
];
const AUTHENTICATED_ONLY_AUTH_ROUTES = ['logoutAll', 'getCurrentUser'];

describe('route protection of the controllers', () => {
  describe('invitations controller', () => {
    const expected: Readonly<Record<string, Permission | undefined>> = {
      listInvitations: 'users:view',
      createInvitation: 'users:create',
      revokeInvitation: 'users:delete',
      acceptInvitation: undefined,
    };

    it('has no route outside the table', () => {
      expect([...routeHandlers(InvitationsController).keys()].sort()).toEqual(
        Object.keys(expected).sort(),
      );
    });

    it.each(Object.entries(expected))('%s requires %s', (route, permission) => {
      const handler = routeHandlers(InvitationsController).get(route);
      expect(handler).toBeDefined();
      expect(permissionOf(handler as () => unknown)).toBe(permission);
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler as () => unknown)).toBeUndefined();
    });
  });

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

  describe('ci webhooks controller', () => {
    it('lists exactly the two provider routes, each @Public and without a permission', () => {
      const handlers = routeHandlers(CiWebhooksController);
      expect([...handlers.keys()].sort()).toEqual(['github', 'gitlab']);
      for (const handler of handlers.values()) {
        expect(
          Reflect.getMetadata(IS_PUBLIC_KEY, handler) ??
            Reflect.getMetadata(IS_PUBLIC_KEY, CiWebhooksController),
        ).toBe(true);
        expect(permissionOf(handler)).toBeUndefined();
      }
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
