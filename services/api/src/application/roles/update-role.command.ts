import type { ICommand } from '@nestjs/cqrs';
import type { UpdateRoleRequest } from '@omniboard/contracts';

export class UpdateRoleCommand implements ICommand {
  constructor(
    readonly organizationId: string,
    readonly actorId: string,
    readonly roleId: string,
    readonly change: UpdateRoleRequest,
  ) {}
}
