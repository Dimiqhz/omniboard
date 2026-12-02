import type { ICommand } from '@nestjs/cqrs';
import type { UpdateMemberRequest } from '@omniboard/contracts';

export class ChangeMemberRoleCommand implements ICommand {
  constructor(
    readonly organizationId: string,
    readonly actorId: string,
    readonly userId: string,
    readonly change: UpdateMemberRequest,
  ) {}
}
