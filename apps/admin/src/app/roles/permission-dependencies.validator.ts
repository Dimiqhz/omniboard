import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { validatePermissionSet, type PermissionDependencyViolation } from '@omniboard/contracts';
import { permissionsOf, type PermissionMatrixValue } from './permission-matrix';

export interface PermissionDependenciesError {
  readonly violations: readonly PermissionDependencyViolation[];
}

/**
 * Validator for the permission matrix group: create, update and delete require view of the same
 * section. It applies the same `contracts` function as the API.
 */
export const permissionDependenciesValidator: ValidatorFn = (
  control: AbstractControl<PermissionMatrixValue>,
): ValidationErrors | null => {
  const result = validatePermissionSet(permissionsOf(control.value));
  if (result.isValid) return null;
  const error: PermissionDependenciesError = { violations: result.violations };
  return { permissionDependencies: error };
};
