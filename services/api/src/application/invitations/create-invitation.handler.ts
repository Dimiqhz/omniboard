import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import type { CreatedInvitation } from '@omniboard/contracts';
import {
  canHoldCustomRole,
  effectivePermissions,
} from '../../domain/access/effective-permissions.js';
import { assertWithinOwnPermissions } from '../../domain/access/grant-scope.js';
import {
  generateInvitationToken,
  hashInvitationToken,
  invitationExpiresAt,
} from '../../domain/access/invitation-token.js';
import { AlreadyMemberError } from '../../domain/errors/already-member.error.js';
import { InvalidRoleAssignmentError } from '../../domain/errors/invalid-role-assignment.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { assertSeatAvailable } from '../billing/assert-seat-available.js';
import { CLOCK, type Clock } from '../clock.port.js';
import { ID_GENERATOR, type IdGenerator } from '../id-generator.port.js';
import { lockOrganizationAndLoadActor } from '../members/acting-member.js';
import {
  ACCESS_UNIT_OF_WORK,
  type AccessUnitOfWork,
  type InvitationRecord,
} from '../members/access-unit-of-work.port.js';
import { CreateInvitationCommand } from './create-invitation.command.js';
import { toInvitationDto } from './invitation-dto.js';

/**
 * Creates an invitation under the organization lock after checking the seat limit; the seat is
 * taken by the invitation, not by its acceptance.
 */
@CommandHandler(CreateInvitationCommand)
export class CreateInvitationHandler implements ICommandHandler<
  CreateInvitationCommand,
  CreatedInvitation
> {
  constructor(
    @Inject(ACCESS_UNIT_OF_WORK) private readonly unitOfWork: AccessUnitOfWork,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  execute(command: CreateInvitationCommand): Promise<CreatedInvitation> {
    const { organizationId, invitation: request } = command;
    const customRoleId = request.customRoleId ?? null;
    return this.unitOfWork.run(async (repositories) => {
      const actor = await lockOrganizationAndLoadActor(
        repositories,
        organizationId,
        command.actorId,
      );
      if (customRoleId !== null && !canHoldCustomRole(request.role)) {
        throw new InvalidRoleAssignmentError('A custom role goes with member or viewer only.');
      }
      const customRole =
        customRoleId === null ? null : await repositories.roles.find(organizationId, customRoleId);
      if (customRoleId !== null && customRole === null) {
        throw new NotFoundError('Role does not exist.');
      }
      assertWithinOwnPermissions(
        actor.permissions,
        effectivePermissions(request.role, customRole?.permissions ?? null),
      );
      if ((await repositories.members.findByEmail(organizationId, request.email)) !== null) {
        throw new AlreadyMemberError('The user is already a member of the organization.');
      }
      const now = this.clock.now();
      await assertSeatAvailable(repositories, organizationId, {
        now,
        isReplacingPendingInvitation: await repositories.invitations.hasPending(
          organizationId,
          request.email,
          now,
        ),
      });

      const token = generateInvitationToken();
      const record: InvitationRecord = {
        id: this.ids.next(),
        email: request.email,
        role: request.role,
        customRoleId,
        tokenHash: hashInvitationToken(token),
        invitedById: command.actorId,
        createdAt: now,
        expiresAt: invitationExpiresAt(now),
      };
      await repositories.invitations.replace(organizationId, record);
      return { invitation: toInvitationDto(record), token };
    });
  }
}
