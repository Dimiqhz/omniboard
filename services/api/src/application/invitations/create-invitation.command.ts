import type { ICommand } from '@nestjs/cqrs';
import type { CreateInvitationRequest } from '@omniboard/contracts';

export class CreateInvitationCommand implements ICommand {
  constructor(
    readonly organizationId: string,
    readonly actorId: string,
    readonly invitation: CreateInvitationRequest,
  ) {}
}
