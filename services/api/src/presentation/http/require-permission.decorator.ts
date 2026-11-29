import { applyDecorators, HttpStatus, SetMetadata } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { apiErrorBodySchema, type Permission } from '@omniboard/contracts';
import { toOpenApiSchema } from './openapi-schema.js';

export const REQUIRED_PERMISSION_KEY = Symbol('REQUIRED_PERMISSION');

/**
 * Requires a permission on the resource named by the path (`:organizationId`, `:projectId` or
 * `:boardId`), checked by `PermissionGuard`. Also documents the Bearer scheme and the 401/403
 * responses.
 */
export function RequirePermission(permission: Permission): MethodDecorator & ClassDecorator {
  const schema = toOpenApiSchema(apiErrorBodySchema, 'output');
  return applyDecorators(
    SetMetadata(REQUIRED_PERMISSION_KEY, permission),
    ApiBearerAuth(),
    ApiResponse({
      status: HttpStatus.UNAUTHORIZED,
      description: 'INVALID_SESSION: access JWT нет, он просрочен или недействителен',
      schema,
    }),
    ApiResponse({
      status: HttpStatus.FORBIDDEN,
      description: `FORBIDDEN: у роли нет права ${permission}, объект чужой организации или не существует`,
      schema,
    }),
  );
}
