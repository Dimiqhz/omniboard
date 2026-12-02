import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Query,
} from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  memberListQuerySchema,
  memberPageSchema,
  memberSchema,
  updateMemberRequestSchema,
  type Member,
  type MemberListQuery,
  type MemberPage,
  type UpdateMemberRequest,
} from '@omniboard/contracts';
import { z } from 'zod';
import { ListMembersQuery } from '../../application/members/list-members.query.js';
import { ChangeMemberRoleCommand } from '../../application/members/change-member-role.command.js';
import { RemoveMemberCommand } from '../../application/members/remove-member.command.js';
import { CurrentPrincipal, type Principal } from './current-principal.decorator.js';
import { ApiErrors, ApiJsonBody, ApiJsonResult } from './openapi-decorators.js';
import { RequirePermission } from './require-permission.decorator.js';
import { ZodValidationPipe } from './zod-validation.pipe.js';

const uuidPipe = new ZodValidationPipe(z.uuid());

/**
 * Members of an organization. Reading needs `users:view`, changing a role `users:update`, removing
 * `users:delete`.
 */
@ApiTags('members')
@Controller('organizations/:organizationId/members')
export class MembersController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  @Get()
  @RequirePermission('users:view')
  @ApiOperation({ summary: 'Участники организации: страница с сортировкой и фильтрами' })
  @ApiJsonResult(HttpStatus.OK, memberPageSchema)
  @ApiErrors(HttpStatus.BAD_REQUEST)
  listMembers(
    @Param('organizationId', uuidPipe) organizationId: string,
    @Query(new ZodValidationPipe(memberListQuerySchema)) query: MemberListQuery,
  ): Promise<MemberPage> {
    return this.queryBus.execute<ListMembersQuery, MemberPage>(
      new ListMembersQuery(organizationId, query),
    );
  }

  @Patch(':userId')
  @RequirePermission('users:update')
  @ApiOperation({ summary: 'Сменить роль участника' })
  @ApiJsonBody(updateMemberRequestSchema)
  @ApiJsonResult(HttpStatus.OK, memberSchema)
  @ApiErrors(
    HttpStatus.BAD_REQUEST,
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.PAYLOAD_TOO_LARGE,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  changeRole(
    @CurrentPrincipal() principal: Principal,
    @Param('organizationId', uuidPipe) organizationId: string,
    @Param('userId', uuidPipe) userId: string,
    @Body(new ZodValidationPipe(updateMemberRequestSchema)) body: UpdateMemberRequest,
  ): Promise<Member> {
    return this.commandBus.execute<ChangeMemberRoleCommand, Member>(
      new ChangeMemberRoleCommand(organizationId, principal.userId, userId, body),
    );
  }

  @Delete(':userId')
  @RequirePermission('users:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Убрать участника из организации' })
  @ApiNoContentResponse({ description: 'Участник убран' })
  @ApiErrors(HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  async removeMember(
    @CurrentPrincipal() principal: Principal,
    @Param('organizationId', uuidPipe) organizationId: string,
    @Param('userId', uuidPipe) userId: string,
  ): Promise<void> {
    await this.commandBus.execute<RemoveMemberCommand, undefined>(
      new RemoveMemberCommand(organizationId, principal.userId, userId),
    );
  }
}
