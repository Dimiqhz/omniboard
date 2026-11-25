import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import type { HealthResponse } from '@omniboard/contracts';
import type { Response } from 'express';
import { GetHealthQuery } from '../../application/health/get-health.query.js';

@Controller('health')
export class HealthController {
  constructor(private readonly queryBus: QueryBus) {}

  @Get()
  async getHealth(@Res({ passthrough: true }) response: Response): Promise<HealthResponse> {
    const health = await this.queryBus.execute<GetHealthQuery, HealthResponse>(
      new GetHealthQuery(),
    );
    response.status(health.status === 'ok' ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    response.setHeader('Cache-Control', 'no-store');
    return health;
  }
}
