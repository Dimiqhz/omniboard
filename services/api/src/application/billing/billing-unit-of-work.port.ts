import type { BillingPlan } from '@omniboard/contracts';
import type { OrganizationPlanRecord } from './organization-plan.js';
import type { PlanUsageReader } from './plan-usage.port.js';

export interface BillingOrganizations {
  /**
   * Locks the organization row until the transaction ends and returns its purchased plan, or `null`
   * if there is no such organization. Plan changes, new seats and new boards are decided under this
   * lock; organizations are locked first.
   */
  lockForUpdate(organizationId: string): Promise<OrganizationPlanRecord | null>;

  applySubscription(organizationId: string, plan: BillingPlan, seatCount: number): Promise<void>;
}

export interface InvoiceRecord {
  readonly id: string;
  readonly number: string;
  readonly plan: BillingPlan;
  readonly seats: number;
  readonly amountKopecks: number;
  readonly periodStart: Date;
  readonly periodEnd: Date;
  readonly status: 'paid_demo';
  readonly issuedAt: Date;
}

export interface InvoiceStore {
  count(organizationId: string): Promise<number>;

  insert(organizationId: string, invoice: InvoiceRecord): Promise<void>;
}

export interface BillingRepositories {
  readonly organizations: BillingOrganizations;
  readonly usage: PlanUsageReader;
  readonly invoices: InvoiceStore;
}

export interface BillingUnitOfWork {
  /**
   * Runs `work` in one transaction; on error all writes are rolled back and the error is rethrown.
   */
  run<T>(work: (repositories: BillingRepositories) => Promise<T>): Promise<T>;
}

export const BILLING_UNIT_OF_WORK = Symbol('BILLING_UNIT_OF_WORK');
