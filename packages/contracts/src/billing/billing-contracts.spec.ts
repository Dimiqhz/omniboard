import { describe, expect, it } from 'vitest';
import { billingOverviewSchema } from './billing-overview.js';
import { BILLING_PLANS, billingPlanSchema } from './billing-plan.js';
import { invoiceListQuerySchema } from './invoice-list-query.js';
import { invoiceSchema } from './invoice.js';
import {
  BILLING_SEATS_REQUEST_MAX,
  planChangeRequestSchema,
  planQuoteQuerySchema,
} from './plan-change-request.js';
import { planQuoteSchema } from './plan-quote.js';

const PERIOD = { start: '2026-11-01T00:00:00.000Z', end: '2026-12-01T00:00:00.000Z' };

describe('billingPlanSchema', () => {
  it('lists free, team and business', () => {
    expect([...BILLING_PLANS]).toEqual(['free', 'team', 'business']);
  });

  it('rejects an unknown plan', () => {
    expect(billingPlanSchema.safeParse('enterprise').success).toBe(false);
  });
});

describe('planChangeRequestSchema', () => {
  it('accepts a plan with a seat count', () => {
    expect(planChangeRequestSchema.parse({ plan: 'team', seats: 10 })).toEqual({
      plan: 'team',
      seats: 10,
    });
  });

  it.each([0, -1, 1.5, BILLING_SEATS_REQUEST_MAX + 1, '10', null])('rejects seats %s', (seats) => {
    expect(planChangeRequestSchema.safeParse({ plan: 'team', seats }).success).toBe(false);
  });

  it('rejects keys that are not part of the request, a card number among them', () => {
    const body = { plan: 'team', seats: 3, cardNumber: '4242424242424242' };
    expect(planChangeRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('planQuoteQuerySchema', () => {
  it('coerces the seat count from the query string', () => {
    expect(planQuoteQuerySchema.parse({ plan: 'business', seats: '25' })).toEqual({
      plan: 'business',
      seats: 25,
    });
  });

  it.each(['', 'abc', '0', '2.5', '10001'])('rejects seats %j', (seats) => {
    expect(planQuoteQuerySchema.safeParse({ plan: 'team', seats }).success).toBe(false);
  });

  it('requires the plan', () => {
    expect(planQuoteQuerySchema.safeParse({ seats: '3' }).success).toBe(false);
  });
});

describe('invoiceListQuerySchema', () => {
  it('defaults to the first page of 25', () => {
    expect(invoiceListQuerySchema.parse({})).toEqual({ page: 1, limit: 25 });
  });

  it.each([{ limit: '101' }, { limit: '0' }, { page: '0' }, { page: '10001' }])(
    'rejects %j',
    (query) => {
      expect(invoiceListQuerySchema.safeParse(query).success).toBe(false);
    },
  );
});

describe('invoiceSchema', () => {
  const invoice = {
    id: '11111111-1111-4111-8111-111111111111',
    number: 'DEMO-000001',
    plan: 'team',
    seats: 5,
    amountKopecks: 172_500,
    periodStart: PERIOD.start,
    periodEnd: PERIOD.end,
    status: 'paid_demo',
    issuedAt: '2026-11-16T00:00:00.000Z',
  };

  it('accepts an invoice with whole kopecks', () => {
    expect(invoiceSchema.parse(invoice)).toEqual(invoice);
  });

  it.each([1.5, -1])('rejects the amount %s', (amountKopecks) => {
    expect(invoiceSchema.safeParse({ ...invoice, amountKopecks }).success).toBe(false);
  });
});

describe('planQuoteSchema', () => {
  it('rejects a negative amount to pay', () => {
    const quote = {
      isDemo: true,
      plan: 'free',
      seats: 5,
      periodStart: PERIOD.start,
      periodEnd: PERIOD.end,
      creditKopecks: 100,
      newPlanCostKopecks: 0,
      amountKopecks: -100,
    };
    expect(planQuoteSchema.safeParse(quote).success).toBe(false);
  });
});

describe('billingOverviewSchema', () => {
  const overview = {
    isDemo: true,
    plan: 'free',
    seats: 5,
    period: PERIOD,
    usage: { members: 2, pendingInvitations: 1, boards: 3 },
    limits: { boards: 3, seats: 5 },
    catalog: [
      {
        plan: 'business',
        name: 'Business',
        seatPriceKopecks: 129_000,
        maxBoards: null,
        maxSeats: 500,
      },
    ],
  };

  it('accepts an overview with an unlimited plan in the catalog', () => {
    expect(billingOverviewSchema.parse(overview)).toEqual(overview);
  });

  it('rejects isDemo: false, so a client cannot be told that payment is real', () => {
    expect(billingOverviewSchema.safeParse({ ...overview, isDemo: false }).success).toBe(false);
  });
});
