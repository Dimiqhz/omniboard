import { describe, expect, it } from 'vitest';
import type { BillingPeriod } from './billing-period.js';
import { quotePlanChange } from './plan-quote.js';

const PERIOD: BillingPeriod = {
  start: new Date('2026-11-01T00:00:00.000Z'),
  end: new Date('2026-12-01T00:00:00.000Z'),
};
const HALF_WAY = new Date('2026-11-16T00:00:00.000Z');

describe('quotePlanChange', () => {
  it('charges the rest of the period on the new plan when leaving the free one', () => {
    const quote = quotePlanChange({
      current: { plan: 'free', seats: 5 },
      next: { plan: 'team', seats: 5 },
      period: PERIOD,
      now: HALF_WAY,
    });

    expect(quote).toEqual({
      creditKopecks: 0,
      newPlanCostKopecks: 172_500,
      amountKopecks: 172_500,
    });
  });

  it('gives back the unused rest of the old plan against the new one', () => {
    const quote = quotePlanChange({
      current: { plan: 'team', seats: 5 },
      next: { plan: 'business', seats: 5 },
      period: PERIOD,
      now: HALF_WAY,
    });

    expect(quote).toEqual({
      creditKopecks: 172_500,
      newPlanCostKopecks: 322_500,
      amountKopecks: 150_000,
    });
  });

  it('never asks a negative amount: a surplus of the credit is dropped', () => {
    const quote = quotePlanChange({
      current: { plan: 'business', seats: 5 },
      next: { plan: 'free', seats: 5 },
      period: PERIOD,
      now: HALF_WAY,
    });

    expect(quote).toEqual({ creditKopecks: 322_500, newPlanCostKopecks: 0, amountKopecks: 0 });
  });

  it('is the full price of the new plan at the start of the period', () => {
    const quote = quotePlanChange({
      current: { plan: 'free', seats: 5 },
      next: { plan: 'team', seats: 3 },
      period: PERIOD,
      now: PERIOD.start,
    });

    expect(quote.amountKopecks).toBe(3 * 69_000);
  });

  it('is nothing at the end of the period', () => {
    const quote = quotePlanChange({
      current: { plan: 'team', seats: 3 },
      next: { plan: 'team', seats: 30 },
      period: PERIOD,
      now: PERIOD.end,
    });

    expect(quote).toEqual({ creditKopecks: 0, newPlanCostKopecks: 0, amountKopecks: 0 });
  });

  it('counts a moment outside the period as its nearest edge', () => {
    const next = { plan: 'team', seats: 2 } as const;
    const current = { plan: 'free', seats: 5 } as const;

    const before = quotePlanChange({
      current,
      next,
      period: PERIOD,
      now: new Date('2026-10-01T00:00:00.000Z'),
    });
    const after = quotePlanChange({
      current,
      next,
      period: PERIOD,
      now: new Date('2027-01-01T00:00:00.000Z'),
    });

    expect(before.amountKopecks).toBe(2 * 69_000);
    expect(after.amountKopecks).toBe(0);
  });

  it('rounds half a kopeck up', () => {
    const quote = quotePlanChange({
      current: { plan: 'free', seats: 5 },
      next: { plan: 'team', seats: 1 },
      period: { start: new Date(0), end: new Date(16) },
      now: new Date(15),
    });

    expect(quote.newPlanCostKopecks).toBe(4_313);
  });

  it('rounds below half a kopeck down', () => {
    const quote = quotePlanChange({
      current: { plan: 'free', seats: 5 },
      next: { plan: 'team', seats: 1 },
      period: { start: new Date(0), end: new Date(7) },
      now: new Date(6),
    });

    expect(quote.newPlanCostKopecks).toBe(9_857);
  });

  it('stays exact for the largest price, where kopecks × milliseconds passes 2^53', () => {
    const period = {
      start: new Date('2026-12-01T00:00:00.000Z'),
      end: new Date('2027-01-01T00:00:00.000Z'),
    };

    const quote = quotePlanChange({
      current: { plan: 'free', seats: 5 },
      next: { plan: 'business', seats: 500 },
      period,
      now: period.start,
    });

    expect(quote.newPlanCostKopecks).toBe(500 * 129_000);
  });

  it('returns whole kopecks for any moment of the period', () => {
    for (let hour = 0; hour < 24 * 30; hour += 7) {
      const now = new Date(PERIOD.start.getTime() + hour * 3_600_000 + 1_234);

      const quote = quotePlanChange({
        current: { plan: 'team', seats: 7 },
        next: { plan: 'business', seats: 13 },
        period: PERIOD,
        now,
      });

      expect(Number.isInteger(quote.creditKopecks)).toBe(true);
      expect(Number.isInteger(quote.newPlanCostKopecks)).toBe(true);
      expect(quote.amountKopecks).toBeGreaterThanOrEqual(0);
    }
  });
});
