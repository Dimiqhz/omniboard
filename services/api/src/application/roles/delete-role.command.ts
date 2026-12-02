import type { ICommand } from '@nestjs/cqrs';

export class DeleteRoleCommand implements ICommand {
  constructor(
    readonly organizationId: string,
    readonly actorId: string,
    readonly roleId: string,
  ) {}
}
