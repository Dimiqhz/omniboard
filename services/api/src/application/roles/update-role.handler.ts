import { Inject } from '@nestjs/common';
import { CommandHandler, EventBus, type ICommandHandler, type IEventBus } from '@nestjs/cqrs';
import type { Role } from '@omniboard/contracts';
import { assertWithinOwnPermissions } from '../../domain/access/grant-scope.js';
import { MemberAccessChanged } from '../../domain/access/member-access-changed.event.js';
import { normalizeRoleName } from '../../domain/access/role-name.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { RoleNameTakenError } from '../../domain/errors/role-name-taken.error.js';
import { lockOrganizationAndLoadActor } from '../members/acting-member.js';
import {
  ACCESS_UNIT_OF_WORK,
  type AccessUnitOfWork,
  type RoleRecord,
} from '../members/access-unit-of-work.port.js';
import { assertPermissionSetIsConsistent } from './assert-permission-set.js';
import { toRoleDto } from './role-dto.js';
import { UpdateRoleCommand } from './update-role.command.js';

interface UpdatedRole {
  readonly role: Role;
  /** Members whose permissions changed with the role. */
  readonly affectedUserIds: readonly string[];
}

@CommandHandler(UpdateRoleCommand)
export class UpdateRoleHandler implements ICommandHandler<UpdateRoleCommand, Role> {
  constructor(
    @Inject(ACCESS_UNIT_OF_WORK) private readonly unitOfWork: AccessUnitOfWork,
    @Inject(EventBus) private readonly eventBus: IEventBus,
  ) {}

  async execute(command: UpdateRoleCommand): Promise<Role> {
    const { organizationId, roleId, change } = command;
    if (change.permissions !== undefined) assertPermissionSetIsConsistent(change.permissions);
    const { role, affectedUserIds } = await this.unitOfWork.run(
      async (repositories): Promise<UpdatedRole> => {
        const actor = await lockOrganizationAndLoadActor(
          repositories,
          organizationId,
          command.actorId,
        );
        const current = await repositories.roles.find(organizationId, roleId);
        if (current === null) throw new NotFoundError('Role does not exist.');

        const next: RoleRecord = {
          ...current,
          name: change.name ?? current.name,
          nameNormalized:
            change.name === undefined ? current.nameNormalized : normalizeRoleName(change.name),
          permissions: change.permissions ?? current.permissions,
        };
        assertWithinOwnPermissions(actor.permissions, [
          ...current.permissions,
          ...next.permissions,
        ]);
        const clash = await repositories.roles.findByNormalizedName(
          organizationId,
          next.nameNormalized,
        );
        if (clash !== null && clash.id !== current.id) {
          throw new RoleNameTakenError('The organization already has a role with this name.');
        }
        await repositories.roles.update(organizationId, next);
        const holders = await repositories.members.listUserIdsWithCustomRole(
          organizationId,
          roleId,
        );
        return { role: toRoleDto(next, holders.length), affectedUserIds: holders };
      },
    );
    if (change.permissions !== undefined) {
      this.eventBus.publishAll(
        affectedUserIds.map((userId) => new MemberAccessChanged(organizationId, userId)),
      );
    }
    return role;
  }
}
