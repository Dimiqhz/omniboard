import type { IQuery } from '@nestjs/cqrs';

export class GetBillingQuery implements IQuery {
  constructor(readonly organizationId: string) {}
}
