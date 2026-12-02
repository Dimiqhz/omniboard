import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { InvoicePage } from '@omniboard/contracts';
import { BILLING_DIRECTORY, type BillingDirectory } from './billing-directory.port.js';
import { ListInvoicesQuery } from './list-invoices.query.js';

@QueryHandler(ListInvoicesQuery)
export class ListInvoicesHandler implements IQueryHandler<ListInvoicesQuery, InvoicePage> {
  constructor(@Inject(BILLING_DIRECTORY) private readonly directory: BillingDirectory) {}

  execute(query: ListInvoicesQuery): Promise<InvoicePage> {
    return this.directory.listInvoices(query.organizationId, query.filter);
  }
}
