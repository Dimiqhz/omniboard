import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { lockOrganizationAndLoadActor } from '../members/acting-member.js';
import { ACCESS_UNIT_OF_WORK, type AccessUnitOfWork } from '../members/access-unit-of-work.port.js';
import { RevokeInvitationCommand } from './revoke-invitation.command.js';

@CommandHandler(RevokeInvitationCommand)
export class RevokeInvitationHandler implements ICommandHandler<
  RevokeInvitationCommand,
  undefined
> {
  constructor(@Inject(ACCESS_UNIT_OF_WORK) private readonly unitOfWork: AccessUnitOfWork) {}

  async execute(command: RevokeInvitationCommand): Promise<undefined> {
    await this.unitOfWork.run(async (repositories) => {
      await lockOrganizationAndLoadActor(repositories, command.organizationId, command.actorId);
      const isRemoved = await repositories.invitations.remove(
        command.organizationId,
        command.invitationId,
      );
      if (!isRemoved) throw new NotFoundError('Invitation does not exist.');
    });
    return undefined;
  }
}
