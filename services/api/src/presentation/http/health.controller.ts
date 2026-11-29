import { Controller, Get, HttpStatus, Res, UseGuards } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { healthResponseSchema, type HealthResponse } from '@omniboard/contracts';
import type { Response } from 'express';
import { GetHealthQuery } from '../../application/health/get-health.query.js';
import { toOpenApiSchema } from './openapi-schema.js';
import { Public } from './public.decorator.js';
import { RateLimit, RateLimitGuard } from './rate-limit.guard.js';

const healthSchema = toOpenApiSchema(healthResponseSchema, 'output');

@ApiTags('health')
@Controller('health')
@Public()
@UseGuards(RateLimitGuard)
export class HealthController {
  constructor(private readonly queryBus: QueryBus) {}

  @Get()
  @RateLimit('health')
  @ApiOperation({ summary: 'Состояние API, PostgreSQL и Redis' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Все зависимости доступны',
    schema: healthSchema,
  })
  @ApiResponse({
    status: HttpStatus.TOO_MANY_REQUESTS,
    description: 'Слишком много запросов с одного адреса; Retry-After в секундах',
  })
  @ApiResponse({
    status: HttpStatus.SERVICE_UNAVAILABLE,
    description: 'Хотя бы одна зависимость недоступна',
    schema: healthSchema,
  })
  async getHealth(@Res({ passthrough: true }) response: Response): Promise<HealthResponse> {
    const health = await this.queryBus.execute<GetHealthQuery, HealthResponse>(
      new GetHealthQuery(),
    );
    response.status(health.status === 'ok' ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    response.setHeader('Cache-Control', 'no-store');
    return health;
  }
}
