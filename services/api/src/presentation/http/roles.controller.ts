import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  createRoleRequestSchema,
  roleListSchema,
  roleNameAvailabilitySchema,
  roleNameAvailableQuerySchema,
  roleSchema,
  updateRoleRequestSchema,
  type CreateRoleRequest,
  type Role,
  type RoleList,
  type RoleNameAvailability,
  type RoleNameAvailableQuery,
  type UpdateRoleRequest,
} from '@omniboard/contracts';
import { z } from 'zod';
import { CheckRoleNameAvailableQuery } from '../../application/roles/check-role-name-available.query.js';
import { CreateRoleCommand } from '../../application/roles/create-role.command.js';
import { DeleteRoleCommand } from '../../application/roles/delete-role.command.js';
import { ListRolesQuery } from '../../application/roles/list-roles.query.js';
import { UpdateRoleCommand } from '../../application/roles/update-role.command.js';
import { CurrentPrincipal, type Principal } from './current-principal.decorator.js';
import { ApiErrors, ApiJsonBody, ApiJsonResult } from './openapi-decorators.js';
import { RateLimit, RateLimitGuard } from './rate-limit.guard.js';
import { RequirePermission } from './require-permission.decorator.js';
import { ZodValidationPipe } from './zod-validation.pipe.js';

const uuidPipe = new ZodValidationPipe(z.uuid());

/**
 * Roles of an organization. Reading needs `users:view`; create, update and delete need
 * `users:create`, `users:update` and `users:delete`.
 */
@ApiTags('roles')
@UseGuards(RateLimitGuard)
@Controller('organizations/:organizationId/roles')
export class RolesController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  @Get()
  @RequirePermission('users:view')
  @ApiOperation({ summary: 'Роли организации с числом участников' })
  @ApiJsonResult(HttpStatus.OK, roleListSchema)
  @ApiErrors(HttpStatus.BAD_REQUEST)
  listRoles(@Param('organizationId', uuidPipe) organizationId: string): Promise<RoleList> {
    return this.queryBus.execute<ListRolesQuery, RoleList>(new ListRolesQuery(organizationId));
  }

  @Get('name-available')
  @RequirePermission('users:view')
  @RateLimit('invite')
  @ApiOperation({ summary: 'Свободно ли название роли (для асинхронной проверки формы)' })
  @ApiJsonResult(HttpStatus.OK, roleNameAvailabilitySchema)
  @ApiErrors(HttpStatus.BAD_REQUEST)
  isNameAvailable(
    @Param('organizationId', uuidPipe) organizationId: string,
    @Query(new ZodValidationPipe(roleNameAvailableQuerySchema)) query: RoleNameAvailableQuery,
  ): Promise<RoleNameAvailability> {
    return this.queryBus.execute<CheckRoleNameAvailableQuery, RoleNameAvailability>(
      new CheckRoleNameAvailableQuery(organizationId, query.name, query.exceptRoleId),
    );
  }

  @Post()
  @RequirePermission('users:create')
  @ApiOperation({ summary: 'Создать роль' })
  @ApiJsonBody(createRoleRequestSchema)
  @ApiJsonResult(HttpStatus.CREATED, roleSchema)
  @ApiErrors(HttpStatus.BAD_REQUEST, HttpStatus.CONFLICT, HttpStatus.PAYLOAD_TOO_LARGE)
  createRole(
    @CurrentPrincipal() principal: Principal,
    @Param('organizationId', uuidPipe) organizationId: string,
    @Body(new ZodValidationPipe(createRoleRequestSchema)) body: CreateRoleRequest,
  ): Promise<Role> {
    return this.commandBus.execute<CreateRoleCommand, Role>(
      new CreateRoleCommand(organizationId, principal.userId, body),
    );
  }

  @Patch(':roleId')
  @RequirePermission('users:update')
  @ApiOperation({ summary: 'Изменить название или права роли' })
  @ApiJsonBody(updateRoleRequestSchema)
  @ApiJsonResult(HttpStatus.OK, roleSchema)
  @ApiErrors(
    HttpStatus.BAD_REQUEST,
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.PAYLOAD_TOO_LARGE,
  )
  updateRole(
    @CurrentPrincipal() principal: Principal,
    @Param('organizationId', uuidPipe) organizationId: string,
    @Param('roleId', uuidPipe) roleId: string,
    @Body(new ZodValidationPipe(updateRoleRequestSchema)) body: UpdateRoleRequest,
  ): Promise<Role> {
    return this.commandBus.execute<UpdateRoleCommand, Role>(
      new UpdateRoleCommand(organizationId, principal.userId, roleId, body),
    );
  }

  @Delete(':roleId')
  @RequirePermission('users:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Удалить роль, если она никому не назначена' })
  @ApiNoContentResponse({ description: 'Роль удалена' })
  @ApiErrors(HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  async deleteRole(
    @CurrentPrincipal() principal: Principal,
    @Param('organizationId', uuidPipe) organizationId: string,
    @Param('roleId', uuidPipe) roleId: string,
  ): Promise<void> {
    await this.commandBus.execute<DeleteRoleCommand, undefined>(
      new DeleteRoleCommand(organizationId, principal.userId, roleId),
    );
  }
}
