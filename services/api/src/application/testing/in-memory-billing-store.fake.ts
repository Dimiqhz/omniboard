import type { InvoiceListQuery, InvoicePage } from '@omniboard/contracts';
import type { BillingDirectory, BillingState } from '../billing/billing-directory.port.js';
import { toInvoiceDto } from '../billing/invoice-dto.js';
import type {
  BillingRepositories,
  BillingUnitOfWork,
  InvoiceRecord,
} from '../billing/billing-unit-of-work.port.js';
import type { OrganizationPlanRecord } from '../billing/organization-plan.js';

/** In-memory store of organizations with their plans, usage counts and invoices. */
export class InMemoryBillingStore {
  readonly plans = new Map<string, OrganizationPlanRecord>();
  readonly usage = new Map<
    string,
    { members: number; pendingInvitations: number; boards: number }
  >();
  readonly invoices = new Map<string, InvoiceRecord[]>();
  /** Organizations locked by the running work, in order. */
  readonly lockLog: string[] = [];

  addOrganization(
    organizationId: string,
    plan: OrganizationPlanRecord,
    usage: { members: number; pendingInvitations: number; boards: number } = {
      members: 1,
      pendingInvitations: 0,
      boards: 0,
    },
  ): void {
    this.plans.set(organizationId, plan);
    this.usage.set(organizationId, usage);
    this.invoices.set(organizationId, []);
  }

  stateOf(organizationId: string): BillingState | null {
    const plan = this.plans.get(organizationId);
    const usage = this.usage.get(organizationId);
    return plan === undefined || usage === undefined ? null : { ...plan, usage };
  }

  invoicesOf(organizationId: string): InvoiceRecord[] {
    return this.invoices.get(organizationId) ?? [];
  }
}

function repositoriesOver(store: InMemoryBillingStore): BillingRepositories {
  return {
    organizations: {
      lockForUpdate: (organizationId) => {
        store.lockLog.push(organizationId);
        return Promise.resolve(store.plans.get(organizationId) ?? null);
      },
      applySubscription: (organizationId, plan, seatCount) => {
        const current = store.plans.get(organizationId);
        if (current !== undefined) store.plans.set(organizationId, { ...current, plan, seatCount });
        return Promise.resolve();
      },
    },
    usage: {
      countMembers: (organizationId) =>
        Promise.resolve(store.usage.get(organizationId)?.members ?? 0),
      countPendingInvitations: (organizationId) =>
        Promise.resolve(store.usage.get(organizationId)?.pendingInvitations ?? 0),
      countBoards: (organizationId) =>
        Promise.resolve(store.usage.get(organizationId)?.boards ?? 0),
    },
    invoices: {
      count: (organizationId) => Promise.resolve(store.invoicesOf(organizationId).length),
      insert: (organizationId, invoice) => {
        store.invoicesOf(organizationId).push(invoice);
        return Promise.resolve();
      },
    },
  };
}

/**
 * Runs work against the store and restores it if the work fails, like a rolled-back transaction.
 */
export class InMemoryBillingUnitOfWork implements BillingUnitOfWork {
  constructor(private readonly store: InMemoryBillingStore) {}

  async run<T>(work: (repositories: BillingRepositories) => Promise<T>): Promise<T> {
    const plans = new Map(this.store.plans);
    const invoices = new Map([...this.store.invoices].map(([id, list]) => [id, [...list]]));
    try {
      return await work(repositoriesOver(this.store));
    } catch (error) {
      this.store.plans.clear();
      plans.forEach((plan, id) => this.store.plans.set(id, plan));
      this.store.invoices.clear();
      invoices.forEach((list, id) => this.store.invoices.set(id, list));
      throw error;
    }
  }
}

/** Reads from the in-memory billing store; invoices are listed newest first, as in the database. */
export class InMemoryBillingDirectory implements BillingDirectory {
  constructor(private readonly store: InMemoryBillingStore) {}

  loadState(organizationId: string): Promise<BillingState | null> {
    return Promise.resolve(this.store.stateOf(organizationId));
  }

  listInvoices(organizationId: string, query: InvoiceListQuery): Promise<InvoicePage> {
    const newestFirst = [...this.store.invoicesOf(organizationId)].reverse();
    const start = (query.page - 1) * query.limit;
    return Promise.resolve({
      items: newestFirst.slice(start, start + query.limit).map(toInvoiceDto),
      total: newestFirst.length,
      page: query.page,
      limit: query.limit,
    });
  }
}
