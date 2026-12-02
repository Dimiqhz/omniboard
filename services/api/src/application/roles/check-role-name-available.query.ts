import type { IQuery } from '@nestjs/cqrs';

export class CheckRoleNameAvailableQuery implements IQuery {
  constructor(
    readonly organizationId: string,
    readonly name: string,
    readonly exceptRoleId: string | undefined,
  ) {}
}
