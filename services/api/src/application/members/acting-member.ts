import type { Permission } from '@omniboard/contracts';
import { effectivePermissions } from '../../domain/access/effective-permissions.js';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import type { AccessRepositories, MemberRecord } from './access-unit-of-work.port.js';

export interface ActingMember {
  readonly member: MemberRecord;
  readonly permissions: readonly Permission[];
}

export function permissionsOf(member: MemberRecord): readonly Permission[] {
  return effectivePermissions(member.role, member.customRolePermissions);
}

/**
 * Locks the organization and reads the actor in the same transaction as the change, so permissions
 * are those at write time. A missing organization or a departed actor results in a refusal.
 */
export async function lockOrganizationAndLoadActor(
  repositories: AccessRepositories,
  organizationId: string,
  actorId: string,
): Promise<ActingMember> {
  const isPresent = await repositories.organizations.lockForUpdate(organizationId);
  const member = isPresent ? await repositories.members.find(organizationId, actorId) : null;
  if (member === null) throw new ForbiddenError('Action is not permitted.');
  return { member, permissions: permissionsOf(member) };
}
