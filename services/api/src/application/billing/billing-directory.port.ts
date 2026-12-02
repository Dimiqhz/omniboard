import type { InvoiceListQuery, InvoicePage } from '@omniboard/contracts';
import type { PlanUsage } from '../../domain/billing/plan-change.js';
import type { OrganizationPlanRecord } from './organization-plan.js';

export interface BillingState extends OrganizationPlanRecord {
  readonly usage: PlanUsage;
}

export interface BillingDirectory {
  /** Plan and usage as of `now`; `null` when the organization does not exist. */
  loadState(organizationId: string, now: Date): Promise<BillingState | null>;

  /** One page of invoices, newest first; the query is already validated. */
  listInvoices(organizationId: string, query: InvoiceListQuery): Promise<InvoicePage>;
}

export const BILLING_DIRECTORY = Symbol('BILLING_DIRECTORY');
