import { LastOwnerRequiredError } from '../errors/last-owner-required.error.js';

export interface OwnerChange {
  /** Current number of owners of the organization, counted under the lock of its row. */
  readonly ownerCount: number;
  readonly isTargetOwner: boolean;
  /** Whether the target is an owner after the change; `false` for a removal. */
  readonly isTargetOwnerAfter: boolean;
}

/** Rejects a change that would leave the organization without an owner. */
export function assertOwnerRemains(change: OwnerChange): void {
  const isLosingOwner = change.isTargetOwner && !change.isTargetOwnerAfter;
  if (isLosingOwner && change.ownerCount <= 1) {
    throw new LastOwnerRequiredError('The organization must keep at least one owner.');
  }
}
