import type { BillingPlan } from '@omniboard/contracts';
import type {
  BillingOrganizations,
  InvoiceRecord,
  InvoiceStore,
} from '../../application/billing/billing-unit-of-work.port.js';
import type { OrganizationPlanRecord } from '../../application/billing/organization-plan.js';
import type {
  OrganizationPlanReader,
  PlanUsageReader,
} from '../../application/billing/plan-usage.port.js';
import type {
  ProjectOrganizationPlan,
  ProjectOrganizations,
} from '../../application/kanban-unit-of-work.port.js';
import type { Prisma } from './generated/client.js';

const PLAN_SELECT = {
  plan: true,
  seatCount: true,
  billingPeriodStart: true,
} satisfies Prisma.OrganizationSelect;

function toPlanRecord(
  row: Prisma.OrganizationGetPayload<{ select: typeof PLAN_SELECT }>,
): OrganizationPlanRecord {
  return { plan: row.plan, seatCount: row.seatCount, billingPeriodStart: row.billingPeriodStart };
}

/** Locks the organization row; the caller reads it in a separate statement. */
async function lockOrganization(
  db: Prisma.TransactionClient,
  organizationId: string,
): Promise<boolean> {
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM organizations WHERE id = ${organizationId}::uuid FOR UPDATE`;
  return rows.length > 0;
}

export class PrismaOrganizationPlanReader implements OrganizationPlanReader {
  constructor(private readonly db: Prisma.TransactionClient) {}

  async find(organizationId: string): Promise<OrganizationPlanRecord | null> {
    const row = await this.db.organization.findUnique({
      where: { id: organizationId },
      select: PLAN_SELECT,
    });
    return row === null ? null : toPlanRecord(row);
  }
}

export class PrismaBillingOrganizations implements BillingOrganizations {
  private readonly plans: PrismaOrganizationPlanReader;

  constructor(private readonly db: Prisma.TransactionClient) {
    this.plans = new PrismaOrganizationPlanReader(db);
  }

  async lockForUpdate(organizationId: string): Promise<OrganizationPlanRecord | null> {
    if (!(await lockOrganization(this.db, organizationId))) return null;
    return this.plans.find(organizationId);
  }

  async applySubscription(
    organizationId: string,
    plan: BillingPlan,
    seatCount: number,
  ): Promise<void> {
    await this.db.organization.update({ where: { id: organizationId }, data: { plan, seatCount } });
  }
}

export class PrismaProjectOrganizations implements ProjectOrganizations {
  private readonly plans: PrismaOrganizationPlanReader;

  constructor(private readonly db: Prisma.TransactionClient) {
    this.plans = new PrismaOrganizationPlanReader(db);
  }

  async lockByProject(projectId: string): Promise<ProjectOrganizationPlan | null> {
    const rows = await this.db.$queryRaw<{ id: string }[]>`
      SELECT o.id FROM organizations o
      JOIN projects p ON p.organization_id = o.id
      WHERE p.id = ${projectId}::uuid
      FOR UPDATE OF o`;
    const organizationId = rows[0]?.id;
    if (organizationId === undefined) return null;
    const plan = await this.plans.find(organizationId);
    return plan === null ? null : { organizationId, ...plan };
  }

  async lockById(organizationId: string): Promise<ProjectOrganizationPlan | null> {
    if (!(await lockOrganization(this.db, organizationId))) return null;
    const plan = await this.plans.find(organizationId);
    return plan === null ? null : { organizationId, ...plan };
  }
}

export class PrismaPlanUsageReader implements PlanUsageReader {
  constructor(private readonly db: Prisma.TransactionClient) {}

  countMembers(organizationId: string): Promise<number> {
    return this.db.membership.count({ where: { organizationId } });
  }

  countPendingInvitations(organizationId: string, now: Date): Promise<number> {
    return this.db.invitation.count({ where: { organizationId, expiresAt: { gt: now } } });
  }

  countBoards(organizationId: string): Promise<number> {
    return this.db.board.count({ where: { archivedAt: null, project: { organizationId } } });
  }
}

export class PrismaInvoiceStore implements InvoiceStore {
  constructor(private readonly db: Prisma.TransactionClient) {}

  count(organizationId: string): Promise<number> {
    return this.db.invoice.count({ where: { organizationId } });
  }

  async insert(organizationId: string, invoice: InvoiceRecord): Promise<void> {
    await this.db.invoice.create({
      data: {
        id: invoice.id,
        organizationId,
        number: invoice.number,
        plan: invoice.plan,
        seats: invoice.seats,
        amountKopecks: invoice.amountKopecks,
        periodStart: invoice.periodStart,
        periodEnd: invoice.periodEnd,
        status: invoice.status,
        issuedAt: invoice.issuedAt,
      },
    });
  }
}
