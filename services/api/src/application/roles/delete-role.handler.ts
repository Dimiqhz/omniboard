import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { assertWithinOwnPermissions } from '../../domain/access/grant-scope.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { RoleInUseError } from '../../domain/errors/role-in-use.error.js';
import { lockOrganizationAndLoadActor } from '../members/acting-member.js';
import { ACCESS_UNIT_OF_WORK, type AccessUnitOfWork } from '../members/access-unit-of-work.port.js';
import { DeleteRoleCommand } from './delete-role.command.js';

@CommandHandler(DeleteRoleCommand)
export class DeleteRoleHandler implements ICommandHandler<DeleteRoleCommand, undefined> {
  constructor(@Inject(ACCESS_UNIT_OF_WORK) private readonly unitOfWork: AccessUnitOfWork) {}

  async execute(command: DeleteRoleCommand): Promise<undefined> {
    const { organizationId, roleId } = command;
    await this.unitOfWork.run(async (repositories) => {
      const actor = await lockOrganizationAndLoadActor(
        repositories,
        organizationId,
        command.actorId,
      );
      const role = await repositories.roles.find(organizationId, roleId);
      if (role === null) throw new NotFoundError('Role does not exist.');
      assertWithinOwnPermissions(actor.permissions, role.permissions);
      if ((await repositories.roles.countUsages(organizationId, roleId)) > 0) {
        throw new RoleInUseError('The role is still assigned to members or invitations.');
      }
      await repositories.roles.remove(organizationId, roleId);
    });
    return undefined;
  }
}
