import { Body, Controller, Get, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  billingOverviewSchema,
  invoiceListQuerySchema,
  invoicePageSchema,
  planChangeRequestSchema,
  planChangeResultSchema,
  planQuoteQuerySchema,
  planQuoteSchema,
  type BillingOverview,
  type InvoiceListQuery,
  type InvoicePage,
  type PlanChangeRequest,
  type PlanChangeResult,
  type PlanQuote,
  type PlanQuoteQuery,
} from '@omniboard/contracts';
import { z } from 'zod';
import { ChangePlanCommand } from '../../application/billing/change-plan.command.js';
import { GetBillingQuery } from '../../application/billing/get-billing.query.js';
import { ListInvoicesQuery } from '../../application/billing/list-invoices.query.js';
import { QuotePlanChangeQuery } from '../../application/billing/quote-plan-change.query.js';
import { ApiErrors, ApiJsonBody, ApiJsonResult } from './openapi-decorators.js';
import { RequirePermission } from './require-permission.decorator.js';
import { ZodValidationPipe } from './zod-validation.pipe.js';

const uuidPipe = new ZodValidationPipe(z.uuid());

/**
 * Demo billing of an organization: plan, seats, invoices. Reading needs `billing:view`, changing
 * the plan `billing:update`; no route takes payment data.
 */
@ApiTags('billing')
@Controller('organizations/:organizationId/billing')
export class BillingController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  @Get()
  @RequirePermission('billing:view')
  @ApiOperation({ summary: 'Тариф, места, использование и лимиты организации (демо)' })
  @ApiJsonResult(HttpStatus.OK, billingOverviewSchema)
  @ApiErrors(HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND)
  getBilling(@Param('organizationId', uuidPipe) organizationId: string): Promise<BillingOverview> {
    return this.queryBus.execute<GetBillingQuery, BillingOverview>(
      new GetBillingQuery(organizationId),
    );
  }

  @Get('quote')
  @RequirePermission('billing:view')
  @ApiOperation({
    summary: 'Во сколько обойдётся смена тарифа сейчас, с пересчётом остатка периода',
  })
  @ApiJsonResult(HttpStatus.OK, planQuoteSchema)
  @ApiErrors(
    HttpStatus.BAD_REQUEST,
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  quotePlanChange(
    @Param('organizationId', uuidPipe) organizationId: string,
    @Query(new ZodValidationPipe(planQuoteQuerySchema)) query: PlanQuoteQuery,
  ): Promise<PlanQuote> {
    return this.queryBus.execute<QuotePlanChangeQuery, PlanQuote>(
      new QuotePlanChangeQuery(organizationId, query),
    );
  }

  @Post('plan-change')
  @RequirePermission('billing:update')
  @ApiOperation({ summary: 'Сменить тариф и число мест; создаёт счёт' })
  @ApiJsonBody(planChangeRequestSchema)
  @ApiJsonResult(HttpStatus.CREATED, planChangeResultSchema)
  @ApiErrors(
    HttpStatus.BAD_REQUEST,
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.PAYLOAD_TOO_LARGE,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  changePlan(
    @Param('organizationId', uuidPipe) organizationId: string,
    @Body(new ZodValidationPipe(planChangeRequestSchema)) body: PlanChangeRequest,
  ): Promise<PlanChangeResult> {
    return this.commandBus.execute<ChangePlanCommand, PlanChangeResult>(
      new ChangePlanCommand(organizationId, body),
    );
  }

  @Get('invoices')
  @RequirePermission('billing:view')
  @ApiOperation({ summary: 'История счетов: страница, новые первыми' })
  @ApiJsonResult(HttpStatus.OK, invoicePageSchema)
  @ApiErrors(HttpStatus.BAD_REQUEST)
  listInvoices(
    @Param('organizationId', uuidPipe) organizationId: string,
    @Query(new ZodValidationPipe(invoiceListQuerySchema)) query: InvoiceListQuery,
  ): Promise<InvoicePage> {
    return this.queryBus.execute<ListInvoicesQuery, InvoicePage>(
      new ListInvoicesQuery(organizationId, query),
    );
  }
}
