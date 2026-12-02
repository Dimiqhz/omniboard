import type { IQuery } from '@nestjs/cqrs';

export class ListRolesQuery implements IQuery {
  constructor(readonly organizationId: string) {}
}
