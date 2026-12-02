import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import type { MembershipRole } from '@omniboard/contracts';

export interface LastOwnerContext {
  /** The member's current role. */
  readonly currentRole: MembershipRole;
  /** Number of owners in the organization; `null` means not yet known, and the server decides. */
  readonly ownerCount: number | null;
}

/**
 * Validator for a group with a `role` control: the last owner cannot be changed to another role.
 */
export function lastOwnerValidator(context: () => LastOwnerContext): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const { currentRole, ownerCount } = context();
    const nextRole: unknown = control.get('role')?.value;
    const isLastOwner = currentRole === 'owner' && ownerCount !== null && ownerCount <= 1;
    return isLastOwner && nextRole !== 'owner' ? { lastOwnerRequired: true } : null;
  };
}
