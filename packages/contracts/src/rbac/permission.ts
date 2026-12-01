import { z } from 'zod';

export const PERMISSIONS = [
  'board:read',
  'board:manage',
  'card:write',
  'chat:read',
  'chat:write',
  'channel:manage',
] as const;

export const permissionSchema = z.enum(PERMISSIONS);

export type Permission = z.infer<typeof permissionSchema>;
