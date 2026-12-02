import { Inject, Injectable } from '@nestjs/common';
import type { Invoice, InvoiceListQuery, InvoicePage } from '@omniboard/contracts';
import type {
  BillingDirectory,
  BillingState,
} from '../../application/billing/billing-directory.port.js';
import { readPlanUsage } from '../../application/billing/read-plan-usage.js';
import type { PrismaClient } from './generated/client.js';
import { PRISMA_CLIENT } from './prisma-client.provider.js';
import {
  PrismaOrganizationPlanReader,
  PrismaPlanUsageReader,
} from './prisma-billing-repositories.js';

function toInvoice(row: {
  id: string;
  number: string;
  plan: Invoice['plan'];
  seats: number;
  amountKopecks: number;
  periodStart: Date;
  periodEnd: Date;
  status: Invoice['status'];
  issuedAt: Date;
}): Invoice {
  return {
    id: row.id,
    number: row.number,
    plan: row.plan,
    seats: row.seats,
    amountKopecks: row.amountKopecks,
    periodStart: row.periodStart.toISOString(),
    periodEnd: row.periodEnd.toISOString(),
    status: row.status,
    issuedAt: row.issuedAt.toISOString(),
  };
}

@Injectable()
export class PrismaBillingDirectory implements BillingDirectory {
  constructor(@Inject(PRISMA_CLIENT) private readonly client: PrismaClient) {}

  async loadState(organizationId: string, now: Date): Promise<BillingState | null> {
    const plan = await new PrismaOrganizationPlanReader(this.client).find(organizationId);
    if (plan === null) return null;
    const usage = await readPlanUsage(new PrismaPlanUsageReader(this.client), organizationId, now);
    return { ...plan, usage };
  }

  async listInvoices(organizationId: string, query: InvoiceListQuery): Promise<InvoicePage> {
    const where = { organizationId };
    const [rows, total] = await Promise.all([
      this.client.invoice.findMany({
        where,
        orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.client.invoice.count({ where }),
    ]);
    return { items: rows.map(toInvoice), total, page: query.page, limit: query.limit };
  }
}
