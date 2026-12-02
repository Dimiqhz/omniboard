import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { RoleNameAvailability } from '@omniboard/contracts';
import { normalizeRoleName } from '../../domain/access/role-name.js';
import { CheckRoleNameAvailableQuery } from './check-role-name-available.query.js';
import { ROLE_DIRECTORY, type RoleDirectory } from './role-directory.port.js';

@QueryHandler(CheckRoleNameAvailableQuery)
export class CheckRoleNameAvailableHandler implements IQueryHandler<
  CheckRoleNameAvailableQuery,
  RoleNameAvailability
> {
  constructor(@Inject(ROLE_DIRECTORY) private readonly directory: RoleDirectory) {}

  async execute(query: CheckRoleNameAvailableQuery): Promise<RoleNameAvailability> {
    const isAvailable = await this.directory.isNameAvailable(
      query.organizationId,
      normalizeRoleName(query.name),
      query.exceptRoleId,
    );
    return { isAvailable };
  }
}
