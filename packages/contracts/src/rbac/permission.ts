import * as z from 'zod';

/** Sections of the permission matrix, in display order. */
export const PERMISSION_SECTIONS = [
  'projects',
  'board',
  'canvas',
  'chat',
  'users',
  'billing',
  'ci',
] as const;

export const PERMISSION_ACTIONS = ['view', 'create', 'update', 'delete'] as const;

/**
 * All permissions as `<section>:<action>` (a 7 × 4 matrix), listed explicitly so the type is a
 * closed union.
 */
export const PERMISSIONS = [
  'projects:view',
  'projects:create',
  'projects:update',
  'projects:delete',
  'board:view',
  'board:create',
  'board:update',
  'board:delete',
  'canvas:view',
  'canvas:create',
  'canvas:update',
  'canvas:delete',
  'chat:view',
  'chat:create',
  'chat:update',
  'chat:delete',
  'users:view',
  'users:create',
  'users:update',
  'users:delete',
  'billing:view',
  'billing:create',
  'billing:update',
  'billing:delete',
  'ci:view',
  'ci:create',
  'ci:update',
  'ci:delete',
] as const;

export const permissionSectionSchema = z.enum(PERMISSION_SECTIONS);
export const permissionActionSchema = z.enum(PERMISSION_ACTIONS);
export const permissionSchema = z.enum(PERMISSIONS);

export type PermissionSection = z.infer<typeof permissionSectionSchema>;
export type PermissionAction = z.infer<typeof permissionActionSchema>;
export type Permission = z.infer<typeof permissionSchema>;

const SECTION_SEPARATOR = ':';

export function sectionOf(permission: Permission): PermissionSection {
  return permissionSectionSchema.parse(permission.slice(0, permission.indexOf(SECTION_SEPARATOR)));
}

export function actionOf(permission: Permission): PermissionAction {
  return permissionActionSchema.parse(permission.slice(permission.indexOf(SECTION_SEPARATOR) + 1));
}
