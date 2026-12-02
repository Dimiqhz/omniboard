import type { MembershipRole, Permission } from '@omniboard/contracts';
import { ForbiddenError } from '../errors/forbidden.error.js';

/**
 * Requires every permission in `granted` to be held by the actor, so nobody can grant or edit more
 * than they have (prevents privilege escalation).
 */
export function assertWithinOwnPermissions(
  actorPermissions: readonly Permission[],
  granted: readonly Permission[],
): void {
  const held = new Set(actorPermissions);
  if (granted.some((permission) => !held.has(permission))) {
    throw new ForbiddenError('The action would grant more than the caller holds.');
  }
}

/** Only owners may create or remove owners. */
export function assertOwnerMayBeTouched(actorRole: MembershipRole, touchesOwner: boolean): void {
  if (touchesOwner && actorRole !== 'owner') {
    throw new ForbiddenError('Only an owner may change the owner role.');
  }
}
