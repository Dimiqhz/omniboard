import { Controller, Get, HttpStatus, Param, Query } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  analyticsFlowQuerySchema,
  flowReportSchema,
  type AnalyticsFlowQuery,
  type FlowReport,
} from '@omniboard/contracts';
import { z } from 'zod';
import { GetFlowAnalyticsQuery } from '../../application/analytics/get-flow-analytics.query.js';
import { ApiErrors, ApiJsonResult } from './openapi-decorators.js';
import { RequirePermission } from './require-permission.decorator.js';
import { ZodValidationPipe } from './zod-validation.pipe.js';

/**
 * Flow metrics of an organization's project. Requires `projects:view` on the organization; a
 * project of another organization gets the same 403 as any foreign resource.
 */
@ApiTags('analytics')
@Controller('organizations/:organizationId/analytics')
export class AnalyticsController {
  constructor(private readonly queryBus: QueryBus) {}

  @Get('flow')
  @RequirePermission('projects:view')
  @ApiOperation({
    summary:
      'Метрики потока проекта: пропускная способность, lead и cycle time, CFD, WIP, исполнители',
  })
  @ApiQuery({ name: 'projectId', required: true, type: String })
  @ApiQuery({ name: 'from', required: true, type: String, description: 'YYYY-MM-DD, UTC' })
  @ApiQuery({
    name: 'to',
    required: true,
    type: String,
    description: 'YYYY-MM-DD, UTC, не позже чем через 92 дня после from',
  })
  @ApiQuery({ name: 'roleId', required: false, type: String, description: 'Команда: роль' })
  @ApiJsonResult(HttpStatus.OK, flowReportSchema)
  @ApiErrors(HttpStatus.BAD_REQUEST, HttpStatus.UNPROCESSABLE_ENTITY)
  getFlow(
    @Param('organizationId', new ZodValidationPipe(z.uuid())) organizationId: string,
    @Query(new ZodValidationPipe(analyticsFlowQuerySchema)) query: AnalyticsFlowQuery,
  ): Promise<FlowReport> {
    return this.queryBus.execute<GetFlowAnalyticsQuery, FlowReport>(
      new GetFlowAnalyticsQuery(organizationId, query),
    );
  }
}
