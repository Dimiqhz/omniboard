import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { MemberPage } from '@omniboard/contracts';
import { MEMBER_DIRECTORY, type MemberDirectory } from './member-directory.port.js';
import { ListMembersQuery } from './list-members.query.js';

@QueryHandler(ListMembersQuery)
export class ListMembersHandler implements IQueryHandler<ListMembersQuery, MemberPage> {
  constructor(@Inject(MEMBER_DIRECTORY) private readonly directory: MemberDirectory) {}

  execute(query: ListMembersQuery): Promise<MemberPage> {
    return this.directory.list(query.organizationId, query.filter);
  }
}
