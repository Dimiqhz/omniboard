import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { isValidCiRepository, type CiProvider } from '@omniboard/contracts';

export const CI_REPOSITORY_ERROR = 'ciRepository';

/**
 * Validates the repository path with `isValidCiRepository`, as the API does: `owner/name` for
 * GitHub, 2–6 segments for GitLab. Empty values are left to `required`; changing the provider
 * requires `updateValueAndValidity()` on the field.
 */
export function ciRepositoryValidator(provider: () => CiProvider): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value: unknown = control.value;
    if (typeof value !== 'string' || value === '') return null;
    return isValidCiRepository(provider(), value) ? null : { [CI_REPOSITORY_ERROR]: true };
  };
}
