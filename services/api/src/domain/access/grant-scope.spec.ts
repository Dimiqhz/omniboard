import { describe, expect, it } from 'vitest';
import { ForbiddenError } from '../errors/forbidden.error.js';
import { assertOwnerMayBeTouched, assertWithinOwnPermissions } from './grant-scope.js';

describe('assertWithinOwnPermissions', () => {
  it('lets the actor grant what they hold', () => {
    expect(() => {
      assertWithinOwnPermissions(['board:view', 'users:update'], ['board:view']);
    }).not.toThrow();
  });

  it('lets the actor grant nothing', () => {
    expect(() => {
      assertWithinOwnPermissions([], []);
    }).not.toThrow();
  });

  it('refuses a permission the actor lacks, even when all the others are held', () => {
    expect(() => {
      assertWithinOwnPermissions(['board:view', 'users:update'], ['board:view', 'billing:delete']);
    }).toThrow(ForbiddenError);
  });
});

describe('assertOwnerMayBeTouched', () => {
  it('lets an owner touch an owner', () => {
    expect(() => {
      assertOwnerMayBeTouched('owner', true);
    }).not.toThrow();
  });

  it.each(['admin', 'member', 'viewer'] as const)('refuses a %s touching an owner', (role) => {
    expect(() => {
      assertOwnerMayBeTouched(role, true);
    }).toThrow(ForbiddenError);
  });

  it.each(['owner', 'admin', 'member', 'viewer'] as const)(
    'has no say when %s touches no owner',
    (role) => {
      expect(() => {
        assertOwnerMayBeTouched(role, false);
      }).not.toThrow();
    },
  );
});
