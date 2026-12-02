import { describe, expect, it } from 'vitest';
import { InvalidPlanChangeError } from '../../domain/errors/invalid-plan-change.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { PlanDowngradeBlockedError } from '../../domain/errors/plan-downgrade-blocked.error.js';
import {
  InMemoryBillingDirectory,
  InMemoryBillingStore,
  InMemoryBillingUnitOfWork,
} from '../testing/in-memory-billing-store.fake.js';
import { FixedClock } from '../testing/fixed-clock.fake.js';
import { SequentialIdGenerator } from '../testing/sequential-id-generator.fake.js';
import type { OrganizationPlanRecord } from './organization-plan.js';
import { ChangePlanCommand } from './change-plan.command.js';
import { ChangePlanHandler } from './change-plan.handler.js';
import { GetBillingHandler } from './get-billing.handler.js';
import { GetBillingQuery } from './get-billing.query.js';
import { ListInvoicesHandler } from './list-invoices.handler.js';
import { ListInvoicesQuery } from './list-invoices.query.js';
import { QuotePlanChangeHandler } from './quote-plan-change.handler.js';
import { QuotePlanChangeQuery } from './quote-plan-change.query.js';

const ORGANIZATION_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PERIOD_ANCHOR = new Date('2026-11-01T00:00:00.000Z');
const FREE: OrganizationPlanRecord = {
  plan: 'free',
  seatCount: 5,
  billingPeriodStart: PERIOD_ANCHOR,
};

/** The clock is at 2026-11-26 09:00 UTC, leaving 111 of the 720 hours of the November period. */
function setup(
  plan: OrganizationPlanRecord = FREE,
  usage?: { members: number; pendingInvitations: number; boards: number },
) {
  const store = new InMemoryBillingStore();
  store.addOrganization(ORGANIZATION_ID, plan, usage);
  const clock = new FixedClock();
  const ids = new SequentialIdGenerator();
  const directory = new InMemoryBillingDirectory(store);
  const changePlan = (request: ChangePlanCommand['request']) =>
    new ChangePlanHandler(new InMemoryBillingUnitOfWork(store), ids, clock).execute(
      new ChangePlanCommand(ORGANIZATION_ID, request),
    );
  const quote = (request: QuotePlanChangeQuery['request'], organizationId = ORGANIZATION_ID) =>
    new QuotePlanChangeHandler(directory, clock).execute(
      new QuotePlanChangeQuery(organizationId, request),
    );
  return { store, clock, directory, changePlan, quote };
}

describe('ChangePlanHandler', () => {
  it('prices the rest of the period, stores the plan and issues the invoice', async () => {
    const { store, clock, changePlan } = setup();

    const result = await changePlan({ plan: 'team', seats: 5 });

    expect(result.invoice).toEqual({
      id: SequentialIdGenerator.idAt(1),
      number: 'DEMO-000001',
      plan: 'team',
      seats: 5,
      amountKopecks: 53_188,
      periodStart: '2026-11-01T00:00:00.000Z',
      periodEnd: '2026-12-01T00:00:00.000Z',
      status: 'paid_demo',
      issuedAt: clock.now().toISOString(),
    });
    expect(store.plans.get(ORGANIZATION_ID)).toMatchObject({ plan: 'team', seatCount: 5 });
    expect(store.invoicesOf(ORGANIZATION_ID)).toHaveLength(1);
  });

  it('answers with the overview under the new plan: its limits and the usage as it is', async () => {
    const { changePlan } = setup(FREE, { members: 2, pendingInvitations: 1, boards: 3 });

    const { billing } = await changePlan({ plan: 'business', seats: 10 });

    expect(billing).toMatchObject({
      isDemo: true,
      plan: 'business',
      seats: 10,
      usage: { members: 2, pendingInvitations: 1, boards: 3 },
      limits: { boards: null, seats: 10 },
    });
  });

  it('gives back the unused rest of the old plan against the new one', async () => {
    const { changePlan } = setup({ ...FREE, plan: 'team', seatCount: 5 });

    const { invoice } = await changePlan({ plan: 'business', seats: 5 });

    expect(invoice.amountKopecks).toBe(46_250);
  });

  it('numbers the invoices of an organization one after another', async () => {
    const { changePlan } = setup();

    await changePlan({ plan: 'team', seats: 5 });
    const second = await changePlan({ plan: 'team', seats: 8 });

    expect(second.invoice.number).toBe('DEMO-000002');
  });

  it('counts the period in force when the stored one is long over', async () => {
    const { clock, changePlan } = setup();
    clock.advanceMs(10 * 24 * 3_600_000);

    const { invoice } = await changePlan({ plan: 'team', seats: 1 });

    expect([invoice.periodStart, invoice.periodEnd]).toEqual([
      '2026-12-01T00:00:00.000Z',
      '2027-01-01T00:00:00.000Z',
    ]);
  });

  it('issues a zero invoice when moving to the free plan: nothing is paid out', async () => {
    const { changePlan } = setup({ ...FREE, plan: 'team', seatCount: 5 });

    const { invoice } = await changePlan({ plan: 'free', seats: 5 });

    expect(invoice).toMatchObject({ plan: 'free', seats: 5, amountKopecks: 0 });
  });

  it('refuses a downgrade below the boards in use and changes nothing', async () => {
    const { store, changePlan } = setup(
      { ...FREE, plan: 'team', seatCount: 10 },
      { members: 2, pendingInvitations: 0, boards: 5 },
    );

    const refused = changePlan({ plan: 'free', seats: 5 });

    await expect(refused).rejects.toThrow(PlanDowngradeBlockedError);
    await expect(refused).rejects.toMatchObject({
      violations: [{ resource: 'boards', limit: 3, used: 5 }],
    });
    expect(store.plans.get(ORGANIZATION_ID)?.plan).toBe('team');
    expect(store.invoicesOf(ORGANIZATION_ID)).toEqual([]);
  });

  it('refuses seats below the members and pending invitations', async () => {
    const { changePlan } = setup(
      { ...FREE, plan: 'team', seatCount: 10 },
      { members: 4, pendingInvitations: 2, boards: 1 },
    );

    await expect(changePlan({ plan: 'team', seats: 5 })).rejects.toMatchObject({
      violations: [{ resource: 'seats', limit: 5, used: 6 }],
    });
  });

  it('refuses a request that changes nothing', async () => {
    const { store, changePlan } = setup({ ...FREE, plan: 'team', seatCount: 5 });

    await expect(changePlan({ plan: 'team', seats: 5 })).rejects.toThrow(InvalidPlanChangeError);
    expect(store.invoicesOf(ORGANIZATION_ID)).toEqual([]);
  });

  it('refuses more seats than the plan holds', async () => {
    const { changePlan } = setup();

    await expect(changePlan({ plan: 'team', seats: 51 })).rejects.toThrow(InvalidPlanChangeError);
  });

  it('does not know an organization that does not exist', async () => {
    const { store, changePlan } = setup();
    store.plans.delete(ORGANIZATION_ID);

    await expect(changePlan({ plan: 'team', seats: 5 })).rejects.toThrow(NotFoundError);
  });

  it('takes the lock of the organization first', async () => {
    const { store, changePlan } = setup();

    await changePlan({ plan: 'team', seats: 5 });

    expect(store.lockLog).toEqual([ORGANIZATION_ID]);
  });
});

describe('QuotePlanChangeHandler', () => {
  it('quotes what the change would charge, without writing anything', async () => {
    const { store, quote } = setup({ ...FREE, plan: 'team', seatCount: 5 });

    const result = await quote({ plan: 'business', seats: 5 });

    expect(result).toEqual({
      isDemo: true,
      plan: 'business',
      seats: 5,
      periodStart: '2026-11-01T00:00:00.000Z',
      periodEnd: '2026-12-01T00:00:00.000Z',
      creditKopecks: 53_188,
      newPlanCostKopecks: 99_438,
      amountKopecks: 46_250,
    });
    expect(store.invoicesOf(ORGANIZATION_ID)).toEqual([]);
    expect(store.plans.get(ORGANIZATION_ID)?.plan).toBe('team');
  });

  it('quotes the free plan with the seats of the plan whatever number was asked', async () => {
    const { quote } = setup({ ...FREE, plan: 'team', seatCount: 5 });

    await expect(quote({ plan: 'free', seats: 1 })).resolves.toMatchObject({
      plan: 'free',
      seats: 5,
      amountKopecks: 0,
    });
  });

  it('refuses the quote a change would be refused with', async () => {
    const { quote } = setup(FREE, { members: 2, pendingInvitations: 0, boards: 3 });

    await expect(quote({ plan: 'team', seats: 2 })).resolves.toBeDefined();
    await expect(quote({ plan: 'team', seats: 51 })).rejects.toThrow(InvalidPlanChangeError);
  });

  it('does not know an organization that does not exist', async () => {
    const { quote } = setup();

    await expect(
      quote({ plan: 'team', seats: 5 }, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
    ).rejects.toThrow(NotFoundError);
  });
});

describe('GetBillingHandler', () => {
  it('describes the plan, the usage, the limits and the whole catalog', async () => {
    const { directory, clock } = setup(FREE, { members: 3, pendingInvitations: 1, boards: 2 });

    const overview = await new GetBillingHandler(directory, clock).execute(
      new GetBillingQuery(ORGANIZATION_ID),
    );

    expect(overview).toMatchObject({
      isDemo: true,
      plan: 'free',
      seats: 5,
      period: { start: '2026-11-01T00:00:00.000Z', end: '2026-12-01T00:00:00.000Z' },
      usage: { members: 3, pendingInvitations: 1, boards: 2 },
      limits: { boards: 3, seats: 5 },
    });
    expect(overview.catalog.map((offer) => offer.plan)).toEqual(['free', 'team', 'business']);
    expect(overview.catalog.find((offer) => offer.plan === 'business')?.maxBoards).toBeNull();
  });

  it('does not know an organization that does not exist', async () => {
    const { directory, clock } = setup();

    await expect(
      new GetBillingHandler(directory, clock).execute(
        new GetBillingQuery('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
      ),
    ).rejects.toThrow(NotFoundError);
  });
});

describe('ListInvoicesHandler', () => {
  it('returns the page the directory gives, the newest invoice first', async () => {
    const { directory, changePlan } = setup();
    await changePlan({ plan: 'team', seats: 5 });
    await changePlan({ plan: 'team', seats: 6 });

    const page = await new ListInvoicesHandler(directory).execute(
      new ListInvoicesQuery(ORGANIZATION_ID, { page: 1, limit: 1 }),
    );

    expect(page.total).toBe(2);
    expect(page.items.map((invoice) => invoice.number)).toEqual(['DEMO-000002']);
  });
});
