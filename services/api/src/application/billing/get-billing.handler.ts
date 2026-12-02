import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { BillingOverview } from '@omniboard/contracts';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { CLOCK, type Clock } from '../clock.port.js';
import { BILLING_DIRECTORY, type BillingDirectory } from './billing-directory.port.js';
import { toBillingOverview } from './billing-overview.js';
import { GetBillingQuery } from './get-billing.query.js';

@QueryHandler(GetBillingQuery)
export class GetBillingHandler implements IQueryHandler<GetBillingQuery, BillingOverview> {
  constructor(
    @Inject(BILLING_DIRECTORY) private readonly directory: BillingDirectory,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(query: GetBillingQuery): Promise<BillingOverview> {
    const now = this.clock.now();
    const state = await this.directory.loadState(query.organizationId, now);
    if (state === null) throw new NotFoundError('Organization does not exist.');
    return toBillingOverview(state, now);
  }
}
