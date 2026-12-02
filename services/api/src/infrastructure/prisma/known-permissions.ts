import { permissionSchema, type Permission } from '@omniboard/contracts';

/** Rechecks a stored permission list on read: a value outside the matrix grants nothing. */
export function knownPermissions(stored: readonly string[]): Permission[] {
  return stored.flatMap((value) => {
    const parsed = permissionSchema.safeParse(value);
    return parsed.success ? [parsed.data] : [];
  });
}
