import type { ICommand } from '@nestjs/cqrs';

export class RevokeInvitationCommand implements ICommand {
  constructor(
    readonly organizationId: string,
    readonly actorId: string,
    readonly invitationId: string,
  ) {}
}
