import * as z from 'zod';
import { permissionSetSchema } from '../rbac/permission-dependencies.js';
import { roleNameSchema } from './role.js';

export const createRoleRequestSchema = z.strictObject({
  name: roleNameSchema,
  permissions: permissionSetSchema,
});

export const updateRoleRequestSchema = z
  .strictObject({
    name: roleNameSchema.optional(),
    permissions: permissionSetSchema.optional(),
  })
  .refine((body) => body.name !== undefined || body.permissions !== undefined, {
    error: 'Nothing to change',
  });

/** Query of `GET roles/name-available?name=`, used to validate the role name in the form. */
export const roleNameAvailableQuerySchema = z.strictObject({
  name: roleNameSchema,
  /** The role being edited, whose own name counts as available. */
  exceptRoleId: z.uuid().optional(),
});

export const roleNameAvailabilitySchema = z.strictObject({ isAvailable: z.boolean() });

export type CreateRoleRequest = z.infer<typeof createRoleRequestSchema>;
export type UpdateRoleRequest = z.infer<typeof updateRoleRequestSchema>;
export type RoleNameAvailableQuery = z.infer<typeof roleNameAvailableQuerySchema>;
export type RoleNameAvailability = z.infer<typeof roleNameAvailabilitySchema>;
