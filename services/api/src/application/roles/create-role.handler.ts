import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import type { Role } from '@omniboard/contracts';
import { assertWithinOwnPermissions } from '../../domain/access/grant-scope.js';
import { normalizeRoleName } from '../../domain/access/role-name.js';
import { RoleNameTakenError } from '../../domain/errors/role-name-taken.error.js';
import { CLOCK, type Clock } from '../clock.port.js';
import { ID_GENERATOR, type IdGenerator } from '../id-generator.port.js';
import { lockOrganizationAndLoadActor } from '../members/acting-member.js';
import { ACCESS_UNIT_OF_WORK, type AccessUnitOfWork } from '../members/access-unit-of-work.port.js';
import { assertPermissionSetIsConsistent } from './assert-permission-set.js';
import { CreateRoleCommand } from './create-role.command.js';
import { toRoleDto } from './role-dto.js';

@CommandHandler(CreateRoleCommand)
export class CreateRoleHandler implements ICommandHandler<CreateRoleCommand, Role> {
  constructor(
    @Inject(ACCESS_UNIT_OF_WORK) private readonly unitOfWork: AccessUnitOfWork,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(command: CreateRoleCommand): Promise<Role> {
    const { organizationId, role: request } = command;
    assertPermissionSetIsConsistent(request.permissions);
    return await this.unitOfWork.run(async (repositories) => {
      const actor = await lockOrganizationAndLoadActor(
        repositories,
        organizationId,
        command.actorId,
      );
      assertWithinOwnPermissions(actor.permissions, request.permissions);
      const nameNormalized = normalizeRoleName(request.name);
      if (
        (await repositories.roles.findByNormalizedName(organizationId, nameNormalized)) !== null
      ) {
        throw new RoleNameTakenError('The organization already has a role with this name.');
      }
      const record = {
        id: this.ids.next(),
        name: request.name,
        nameNormalized,
        permissions: request.permissions,
        createdAt: this.clock.now(),
      };
      await repositories.roles.insert(organizationId, record);
      return toRoleDto(record, 0);
    });
  }
}
