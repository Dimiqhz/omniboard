import type { IQuery } from '@nestjs/cqrs';

export class ListProjectMembersQuery implements IQuery {
  constructor(
    readonly principalId: string,
    readonly projectId: string,
  ) {}
}
