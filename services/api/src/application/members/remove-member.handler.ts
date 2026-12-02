import { Inject } from '@nestjs/common';
import { CommandHandler, EventBus, type ICommandHandler, type IEventBus } from '@nestjs/cqrs';
import {
  assertOwnerMayBeTouched,
  assertWithinOwnPermissions,
} from '../../domain/access/grant-scope.js';
import { assertOwnerRemains } from '../../domain/access/last-owner.js';
import { MemberAccessChanged } from '../../domain/access/member-access-changed.event.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { lockOrganizationAndLoadActor, permissionsOf } from './acting-member.js';
import { ACCESS_UNIT_OF_WORK, type AccessUnitOfWork } from './access-unit-of-work.port.js';
import { RemoveMemberCommand } from './remove-member.command.js';

@CommandHandler(RemoveMemberCommand)
export class RemoveMemberHandler implements ICommandHandler<RemoveMemberCommand, undefined> {
  constructor(
    @Inject(ACCESS_UNIT_OF_WORK) private readonly unitOfWork: AccessUnitOfWork,
    @Inject(EventBus) private readonly eventBus: IEventBus,
  ) {}

  async execute(command: RemoveMemberCommand): Promise<undefined> {
    const { organizationId, userId } = command;
    await this.unitOfWork.run(async (repositories) => {
      const actor = await lockOrganizationAndLoadActor(
        repositories,
        organizationId,
        command.actorId,
      );
      const target = await repositories.members.find(organizationId, userId);
      if (target === null) throw new NotFoundError('Member does not exist.');

      assertOwnerMayBeTouched(actor.member.role, target.role === 'owner');
      assertWithinOwnPermissions(actor.permissions, permissionsOf(target));
      assertOwnerRemains({
        ownerCount: await repositories.members.countOwners(organizationId),
        isTargetOwner: target.role === 'owner',
        isTargetOwnerAfter: false,
      });

      await repositories.members.remove(organizationId, userId);
    });
    this.eventBus.publish(new MemberAccessChanged(organizationId, userId));
    return undefined;
  }
}
