import { validatePermissionSet, type Permission } from '@omniboard/contracts';
import { PermissionDependencyError } from '../../domain/errors/permission-dependency.error.js';

/**
 * Requires the view permission of a section for any create, update or delete permission in it, as
 * the admin form does.
 */
export function assertPermissionSetIsConsistent(permissions: readonly Permission[]): void {
  const validation = validatePermissionSet(permissions);
  if (!validation.isValid) {
    throw new PermissionDependencyError('A permission is granted without the view of its section.');
  }
}
