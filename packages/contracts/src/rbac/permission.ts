import { z } from 'zod';

export const PERMISSIONS = ['board:read', 'board:manage', 'card:write'] as const;

export const permissionSchema = z.enum(PERMISSIONS);

export type Permission = z.infer<typeof permissionSchema>;
