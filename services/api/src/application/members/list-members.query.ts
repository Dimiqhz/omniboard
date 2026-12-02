import type { IQuery } from '@nestjs/cqrs';
import type { MemberListQuery } from '@omniboard/contracts';

export class ListMembersQuery implements IQuery {
  constructor(
    readonly organizationId: string,
    readonly filter: MemberListQuery,
  ) {}
}
