import type { AbstractControl, ValidationErrors } from '@angular/forms';
import { PROJECT_KEY_PATTERN } from '@omniboard/contracts';

/** A project key is 2 to 10 uppercase Latin letters; empty values are left to `required`. */
export function projectKeyValidator(control: AbstractControl<string>): ValidationErrors | null {
  const value = control.value;
  if (value === '') return null;
  return PROJECT_KEY_PATTERN.test(value) ? null : { projectKey: true };
}
