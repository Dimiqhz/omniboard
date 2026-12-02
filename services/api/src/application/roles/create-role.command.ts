import type { ICommand } from '@nestjs/cqrs';
import type { CreateRoleRequest } from '@omniboard/contracts';

export class CreateRoleCommand implements ICommand {
  constructor(
    readonly organizationId: string,
    readonly actorId: string,
    readonly role: CreateRoleRequest,
  ) {}
}
