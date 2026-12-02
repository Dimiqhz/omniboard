import type { IQuery } from '@nestjs/cqrs';
import type { AnalyticsFlowQuery } from '@omniboard/contracts';

export class GetFlowAnalyticsQuery implements IQuery {
  constructor(
    readonly organizationId: string,
    readonly request: AnalyticsFlowQuery,
  ) {}
}
