import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import type { AcceptedInvitation } from '@omniboard/contracts';
import { hashInvitationToken, isInvitationExpired } from '../../domain/access/invitation-token.js';
import { InvitationInvalidError } from '../../domain/errors/invitation-invalid.error.js';
import { assertSeatAvailable } from '../billing/assert-seat-available.js';
import { CLOCK, type Clock } from '../clock.port.js';
import { ACCESS_UNIT_OF_WORK, type AccessUnitOfWork } from '../members/access-unit-of-work.port.js';
import { AcceptInvitationCommand } from './accept-invitation.command.js';

/** One message for every failure reason, so the caller cannot learn which applied. */
const INVALID_MESSAGE = 'The invitation is not valid.';

/**
 * Accepts an invitation under the organization lock, so one token cannot be accepted twice. The
 * invitation's seat passes to the new member; a refusal rolls back and leaves the token usable.
 */
@CommandHandler(AcceptInvitationCommand)
export class AcceptInvitationHandler implements ICommandHandler<
  AcceptInvitationCommand,
  AcceptedInvitation
> {
  constructor(
    @Inject(ACCESS_UNIT_OF_WORK) private readonly unitOfWork: AccessUnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  execute(command: AcceptInvitationCommand): Promise<AcceptedInvitation> {
    const now = this.clock.now();
    return this.unitOfWork.run(async (repositories) => {
      const invitation = await repositories.invitations.findByTokenHash(
        hashInvitationToken(command.token),
      );
      if (invitation === null) throw new InvitationInvalidError(INVALID_MESSAGE);
      const { organizationId } = invitation;
      if (!(await repositories.organizations.lockForUpdate(organizationId))) {
        throw new InvitationInvalidError(INVALID_MESSAGE);
      }

      const email = await repositories.users.findEmail(command.userId);
      const isForThisUser = email !== null && email === invitation.email;
      const isUsable = isForThisUser && !isInvitationExpired(invitation.expiresAt, now);
      const isMember = (await repositories.members.find(organizationId, command.userId)) !== null;
      if (!isUsable || isMember) throw new InvitationInvalidError(INVALID_MESSAGE);
      if (!(await repositories.invitations.consume(organizationId, invitation.id))) {
        throw new InvitationInvalidError(INVALID_MESSAGE);
      }
      await assertSeatAvailable(repositories, organizationId, {
        now,
        isReplacingPendingInvitation: false,
      });

      await repositories.members.insert(organizationId, {
        userId: command.userId,
        role: invitation.role,
        customRoleId: invitation.customRoleId,
        joinedAt: now,
      });
      return { organizationId, role: invitation.role };
    });
  }
}
