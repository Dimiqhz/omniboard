import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { RoleList } from '@omniboard/contracts';
import { ListRolesQuery } from './list-roles.query.js';
import { ROLE_DIRECTORY, type RoleDirectory } from './role-directory.port.js';

@QueryHandler(ListRolesQuery)
export class ListRolesHandler implements IQueryHandler<ListRolesQuery, RoleList> {
  constructor(@Inject(ROLE_DIRECTORY) private readonly directory: RoleDirectory) {}

  async execute(query: ListRolesQuery): Promise<RoleList> {
    return { items: [...(await this.directory.list(query.organizationId))] };
  }
}
