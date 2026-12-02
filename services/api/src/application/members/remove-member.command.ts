import type { ICommand } from '@nestjs/cqrs';

export class RemoveMemberCommand implements ICommand {
  constructor(
    readonly organizationId: string,
    readonly actorId: string,
    readonly userId: string,
  ) {}
}
