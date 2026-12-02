import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { PlanQuote } from '@omniboard/contracts';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { CLOCK, type Clock } from '../clock.port.js';
import { BILLING_DIRECTORY, type BillingDirectory } from './billing-directory.port.js';
import { proposePlanChange } from './plan-change-proposal.js';
import { QuotePlanChangeQuery } from './quote-plan-change.query.js';

/**
 * Runs the same checks as the plan change without writing, so a change that would be refused gets
 * no quote.
 */
@QueryHandler(QuotePlanChangeQuery)
export class QuotePlanChangeHandler implements IQueryHandler<QuotePlanChangeQuery, PlanQuote> {
  constructor(
    @Inject(BILLING_DIRECTORY) private readonly directory: BillingDirectory,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(query: QuotePlanChangeQuery): Promise<PlanQuote> {
    const now = this.clock.now();
    const state = await this.directory.loadState(query.organizationId, now);
    if (state === null) throw new NotFoundError('Organization does not exist.');
    const { next, period, quote } = proposePlanChange(state, query.request, now);
    return {
      isDemo: true,
      plan: next.plan,
      seats: next.seats,
      periodStart: period.start.toISOString(),
      periodEnd: period.end.toISOString(),
      creditKopecks: quote.creditKopecks,
      newPlanCostKopecks: quote.newPlanCostKopecks,
      amountKopecks: quote.amountKopecks,
    };
  }
}
