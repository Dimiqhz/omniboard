import type { AbstractControl, AsyncValidatorFn, ValidationErrors } from '@angular/forms';
import { catchError, map, of, switchMap, timer, type Observable } from 'rxjs';

export const ROLE_NAME_CHECK_DEBOUNCE_MS = 400;

export interface RoleNameAvailabilityCheck {
  /** Returns `true` if the name is free; the edited role's own name counts as free. */
  readonly isAvailable: (name: string, exceptRoleId: string | undefined) => Observable<boolean>;
  /** The role being edited (`undefined` when creating); read on every check. */
  readonly editedRoleId: () => string | undefined;
}

/** Sends the request after a typing pause; a new value cancels the previous check. */
export function roleNameAvailableValidator(check: RoleNameAvailabilityCheck): AsyncValidatorFn {
  return (control: AbstractControl): Observable<ValidationErrors | null> => {
    const name = String(control.value ?? '').trim();
    if (name === '') return of(null);
    return timer(ROLE_NAME_CHECK_DEBOUNCE_MS).pipe(
      switchMap(() => check.isAvailable(name, check.editedRoleId())),
      map((isAvailable) => (isAvailable ? null : { roleNameTaken: true })),
      catchError(() => of(null)),
    );
  };
}
