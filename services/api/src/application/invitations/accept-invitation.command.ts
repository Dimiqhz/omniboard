import type { ICommand } from '@nestjs/cqrs';

export class AcceptInvitationCommand implements ICommand {
  constructor(
    readonly userId: string,
    readonly token: string,
  ) {}
}
