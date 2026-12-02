import { Inject } from '@nestjs/common';
import { CommandHandler, EventBus, type ICommandHandler, type IEventBus } from '@nestjs/cqrs';
import type { Member, MembershipRole, UpdateMemberRequest } from '@omniboard/contracts';
import {
  canHoldCustomRole,
  effectivePermissions,
} from '../../domain/access/effective-permissions.js';
import {
  assertOwnerMayBeTouched,
  assertWithinOwnPermissions,
} from '../../domain/access/grant-scope.js';
import { assertOwnerRemains } from '../../domain/access/last-owner.js';
import { MemberAccessChanged } from '../../domain/access/member-access-changed.event.js';
import { InvalidRoleAssignmentError } from '../../domain/errors/invalid-role-assignment.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { lockOrganizationAndLoadActor, permissionsOf } from './acting-member.js';
import {
  ACCESS_UNIT_OF_WORK,
  type AccessUnitOfWork,
  type MemberRecord,
} from './access-unit-of-work.port.js';
import { ChangeMemberRoleCommand } from './change-member-role.command.js';
import { toMemberDto } from './member-dto.js';

/**
 * A new role given without a custom role drops the old custom role; a custom role given alone keeps
 * the role.
 */
function nextCustomRoleId(change: UpdateMemberRequest, target: MemberRecord): string | null {
  if (change.customRoleId !== undefined) return change.customRoleId;
  return change.role === undefined ? target.customRoleId : null;
}

@CommandHandler(ChangeMemberRoleCommand)
export class ChangeMemberRoleHandler implements ICommandHandler<ChangeMemberRoleCommand, Member> {
  constructor(
    @Inject(ACCESS_UNIT_OF_WORK) private readonly unitOfWork: AccessUnitOfWork,
    @Inject(EventBus) private readonly eventBus: IEventBus,
  ) {}

  async execute(command: ChangeMemberRoleCommand): Promise<Member> {
    const { organizationId, userId } = command;
    const member = await this.unitOfWork.run(async (repositories) => {
      const actor = await lockOrganizationAndLoadActor(
        repositories,
        organizationId,
        command.actorId,
      );
      const target = await repositories.members.find(organizationId, userId);
      if (target === null) throw new NotFoundError('Member does not exist.');

      const nextRole: MembershipRole = command.change.role ?? target.role;
      const customRoleId = nextCustomRoleId(command.change, target);
      if (customRoleId !== null && !canHoldCustomRole(nextRole)) {
        throw new InvalidRoleAssignmentError('A custom role goes with member or viewer only.');
      }
      const customRole =
        customRoleId === null ? null : await repositories.roles.find(organizationId, customRoleId);
      if (customRoleId !== null && customRole === null) {
        throw new NotFoundError('Role does not exist.');
      }

      assertOwnerMayBeTouched(actor.member.role, target.role === 'owner' || nextRole === 'owner');
      assertWithinOwnPermissions(actor.permissions, [
        ...permissionsOf(target),
        ...effectivePermissions(nextRole, customRole?.permissions ?? null),
      ]);
      assertOwnerRemains({
        ownerCount: await repositories.members.countOwners(organizationId),
        isTargetOwner: target.role === 'owner',
        isTargetOwnerAfter: nextRole === 'owner',
      });

      await repositories.members.setRole(organizationId, userId, nextRole, customRoleId);
      return toMemberDto({ ...target, role: nextRole, customRoleId }, customRole?.name ?? null);
    });
    this.eventBus.publish(new MemberAccessChanged(organizationId, userId));
    return member;
  }
}
