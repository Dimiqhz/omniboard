import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  acceptInvitationRequestSchema,
  acceptedInvitationSchema,
  apiErrorBodySchema,
  createInvitationRequestSchema,
  createdInvitationSchema,
  invitationListSchema,
  type AcceptInvitationRequest,
  type AcceptedInvitation,
  type CreateInvitationRequest,
  type CreatedInvitation,
  type InvitationList,
} from '@omniboard/contracts';
import { z } from 'zod';
import { AcceptInvitationCommand } from '../../application/invitations/accept-invitation.command.js';
import { CreateInvitationCommand } from '../../application/invitations/create-invitation.command.js';
import { ListInvitationsQuery } from '../../application/invitations/list-invitations.query.js';
import { RevokeInvitationCommand } from '../../application/invitations/revoke-invitation.command.js';
import { CurrentPrincipal, type Principal } from './current-principal.decorator.js';
import { ApiErrors, ApiJsonBody, ApiJsonResult } from './openapi-decorators.js';
import { toOpenApiSchema } from './openapi-schema.js';
import { RateLimit, RateLimitGuard } from './rate-limit.guard.js';
import { RequirePermission } from './require-permission.decorator.js';
import { ZodValidationPipe } from './zod-validation.pipe.js';

const uuidPipe = new ZodValidationPipe(z.uuid());

/**
 * Invitations by link: creating needs `users:create`, reading `users:view`, revoking
 * `users:delete`. Any signed-in user may accept, provided the token is valid and the account email
 * is the invited one.
 */
@ApiTags('invitations')
@UseGuards(RateLimitGuard)
@Controller()
export class InvitationsController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  @Get('organizations/:organizationId/invitations')
  @RequirePermission('users:view')
  @ApiOperation({ summary: 'Действующие приглашения организации' })
  @ApiJsonResult(HttpStatus.OK, invitationListSchema)
  @ApiErrors(HttpStatus.BAD_REQUEST)
  listInvitations(
    @Param('organizationId', uuidPipe) organizationId: string,
  ): Promise<InvitationList> {
    return this.queryBus.execute<ListInvitationsQuery, InvitationList>(
      new ListInvitationsQuery(organizationId),
    );
  }

  @Post('organizations/:organizationId/invitations')
  @RequirePermission('users:create')
  @RateLimit('invite')
  @ApiOperation({ summary: 'Пригласить по email; токен возвращается один раз' })
  @ApiJsonBody(createInvitationRequestSchema)
  @ApiJsonResult(HttpStatus.CREATED, createdInvitationSchema)
  @ApiErrors(
    HttpStatus.BAD_REQUEST,
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.PAYLOAD_TOO_LARGE,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  createInvitation(
    @CurrentPrincipal() principal: Principal,
    @Param('organizationId', uuidPipe) organizationId: string,
    @Body(new ZodValidationPipe(createInvitationRequestSchema)) body: CreateInvitationRequest,
  ): Promise<CreatedInvitation> {
    return this.commandBus.execute<CreateInvitationCommand, CreatedInvitation>(
      new CreateInvitationCommand(organizationId, principal.userId, body),
    );
  }

  @Delete('organizations/:organizationId/invitations/:invitationId')
  @RequirePermission('users:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Отозвать приглашение' })
  @ApiNoContentResponse({ description: 'Приглашение отозвано' })
  @ApiErrors(HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND)
  async revokeInvitation(
    @CurrentPrincipal() principal: Principal,
    @Param('organizationId', uuidPipe) organizationId: string,
    @Param('invitationId', uuidPipe) invitationId: string,
  ): Promise<void> {
    await this.commandBus.execute<RevokeInvitationCommand, undefined>(
      new RevokeInvitationCommand(organizationId, principal.userId, invitationId),
    );
  }

  @Post('invitations/accept')
  @HttpCode(HttpStatus.OK)
  @RateLimit('invite')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Принять приглашение; почта учётной записи должна совпасть с приглашённой',
  })
  @ApiJsonBody(acceptInvitationRequestSchema)
  @ApiJsonResult(HttpStatus.OK, acceptedInvitationSchema)
  @ApiResponse({
    status: HttpStatus.GONE,
    description:
      'INVITATION_INVALID: приглашения нет, оно просрочено, использовано или выдано на другой email',
    schema: toOpenApiSchema(apiErrorBodySchema, 'output'),
  })
  @ApiErrors(HttpStatus.BAD_REQUEST, HttpStatus.CONFLICT, HttpStatus.PAYLOAD_TOO_LARGE)
  acceptInvitation(
    @CurrentPrincipal() principal: Principal,
    @Body(new ZodValidationPipe(acceptInvitationRequestSchema)) body: AcceptInvitationRequest,
  ): Promise<AcceptedInvitation> {
    return this.commandBus.execute<AcceptInvitationCommand, AcceptedInvitation>(
      new AcceptInvitationCommand(principal.userId, body.token),
    );
  }
}
