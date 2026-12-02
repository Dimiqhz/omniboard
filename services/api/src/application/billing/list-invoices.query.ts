import type { IQuery } from '@nestjs/cqrs';
import type { InvoiceListQuery } from '@omniboard/contracts';

export class ListInvoicesQuery implements IQuery {
  constructor(
    readonly organizationId: string,
    readonly filter: InvoiceListQuery,
  ) {}
}
