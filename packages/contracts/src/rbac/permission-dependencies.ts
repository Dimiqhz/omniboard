import * as z from 'zod';
import {
  PERMISSIONS,
  actionOf,
  permissionSchema,
  sectionOf,
  type Permission,
  type PermissionSection,
} from './permission.js';

const VIEW_PERMISSION_OF_SECTION: Readonly<Record<PermissionSection, Permission>> = {
  projects: 'projects:view',
  board: 'board:view',
  canvas: 'canvas:view',
  chat: 'chat:view',
  users: 'users:view',
  billing: 'billing:view',
  ci: 'ci:view',
};

/**
 * Permissions each permission depends on: create, update and delete of a section require its view.
 */
export const PERMISSION_DEPENDENCIES: ReadonlyMap<Permission, readonly Permission[]> = new Map(
  PERMISSIONS.map((permission): [Permission, readonly Permission[]] => [
    permission,
    actionOf(permission) === 'view' ? [] : [VIEW_PERMISSION_OF_SECTION[sectionOf(permission)]],
  ]),
);

export interface PermissionDependencyViolation {
  readonly permission: Permission;
  readonly requires: Permission;
}

export type PermissionSetValidation =
  | { readonly isValid: true }
  | { readonly isValid: false; readonly violations: readonly PermissionDependencyViolation[] };

/**
 * Checks that every permission in the set comes with its dependencies; used by both the API and the
 * admin role editor.
 */
export function validatePermissionSet(permissions: readonly Permission[]): PermissionSetValidation {
  const granted = new Set(permissions);
  const violations = permissions.flatMap((permission) =>
    (PERMISSION_DEPENDENCIES.get(permission) ?? [])
      .filter((required) => !granted.has(required))
      .map((requires) => ({ permission, requires })),
  );
  return violations.length === 0 ? { isValid: true } : { isValid: false, violations };
}

/** A list of distinct, known permissions, as held by a stored or submitted role. */
export const permissionSetSchema = z
  .array(permissionSchema)
  .max(PERMISSIONS.length)
  .refine((items) => new Set(items).size === items.length, { error: 'Duplicate permission' });
