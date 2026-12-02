import { applyDecorators, HttpStatus } from '@nestjs/common';
import { ApiBody, ApiResponse } from '@nestjs/swagger';
import { apiErrorBodySchema } from '@omniboard/contracts';
import type { z } from 'zod';
import { toOpenApiSchema } from './openapi-schema.js';

type DocumentedErrorStatus =
  | HttpStatus.BAD_REQUEST
  | HttpStatus.NOT_FOUND
  | HttpStatus.CONFLICT
  | HttpStatus.PAYLOAD_TOO_LARGE
  | HttpStatus.UNPROCESSABLE_ENTITY;

const ERROR_DESCRIPTIONS: Readonly<Record<DocumentedErrorStatus, string>> = {
  [HttpStatus.BAD_REQUEST]: 'VALIDATION_FAILED: тело, параметры пути или запрос не прошли проверку',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND: объект не найден или заархивирован',
  [HttpStatus.CONFLICT]:
    'WIP_LIMIT_EXCEEDED, VERSION_CONFLICT, COLUMN_NOT_EMPTY, PLAN_LIMIT_EXCEEDED, PLAN_DOWNGRADE_BLOCKED: конфликт с текущим состоянием',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'PAYLOAD_TOO_LARGE: тело запроса больше лимита',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'INVALID_POSITION, LIMIT_EXCEEDED: недопустимое значение',
};

/** Documents the request body from the same zod schema that validates it. */
export function ApiJsonBody(schema: z.ZodType): MethodDecorator {
  return ApiBody({ schema: toOpenApiSchema(schema, 'input') });
}

/** Documents the success response from the contracts schema of the response body. */
export function ApiJsonResult(
  status: HttpStatus.OK | HttpStatus.CREATED,
  schema: z.ZodType,
): MethodDecorator {
  return ApiResponse({ status, description: 'Успешно', schema: toOpenApiSchema(schema, 'output') });
}

/** Documents error responses sharing the contracts `{ error: { code, message } }` body. */
export function ApiErrors(...statuses: readonly DocumentedErrorStatus[]): MethodDecorator {
  const schema = toOpenApiSchema(apiErrorBodySchema, 'output');
  return applyDecorators(
    ...statuses.map((status) =>
      ApiResponse({ status, description: ERROR_DESCRIPTIONS[status], schema }),
    ),
  );
}
