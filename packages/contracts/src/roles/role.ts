import * as z from 'zod';
import { permissionSetSchema } from '../rbac/permission-dependencies.js';

export const ROLE_NAME_MAX_LENGTH = 60;

const NO_CONTROL_CHARACTERS = /^[^\p{C}]*$/u;

export const roleNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(ROLE_NAME_MAX_LENGTH)
  .regex(NO_CONTROL_CHARACTERS);

export const roleSchema = z.strictObject({
  id: z.uuid(),
  name: roleNameSchema,
  permissions: permissionSetSchema,
  memberCount: z.number().int().min(0),
  createdAt: z.iso.datetime(),
});

export const roleListSchema = z.strictObject({ items: z.array(roleSchema) });

export type Role = z.infer<typeof roleSchema>;
export type RoleList = z.infer<typeof roleListSchema>;
