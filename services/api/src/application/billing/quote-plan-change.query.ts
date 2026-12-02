import type { IQuery } from '@nestjs/cqrs';
import type { PlanQuoteQuery } from '@omniboard/contracts';

export class QuotePlanChangeQuery implements IQuery {
  constructor(
    readonly organizationId: string,
    readonly request: PlanQuoteQuery,
  ) {}
}
