import { BILLING_PLANS } from '@omniboard/contracts';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PLAN, DEMO_PLAN_CATALOG } from './plan-catalog.js';

describe('DEMO_PLAN_CATALOG', () => {
  it('describes every plan of the contract under its own key', () => {
    expect(Object.keys(DEMO_PLAN_CATALOG)).toEqual([...BILLING_PLANS]);
    for (const plan of BILLING_PLANS) expect(DEMO_PLAN_CATALOG[plan].plan).toBe(plan);
  });

  it('holds the agreed demo prices and limits', () => {
    expect(DEMO_PLAN_CATALOG.free).toMatchObject({
      seatPriceKopecks: 0,
      maxBoards: 3,
      maxSeats: 5,
    });
    expect(DEMO_PLAN_CATALOG.team).toMatchObject({
      seatPriceKopecks: 69_000,
      maxBoards: 20,
      maxSeats: 50,
    });
    expect(DEMO_PLAN_CATALOG.business).toMatchObject({
      seatPriceKopecks: 129_000,
      maxBoards: null,
      maxSeats: 500,
    });
  });

  it('keeps prices as whole kopecks', () => {
    for (const { seatPriceKopecks } of Object.values(DEMO_PLAN_CATALOG)) {
      expect(Number.isInteger(seatPriceKopecks)).toBe(true);
    }
  });

  it('starts organizations on the free plan', () => {
    expect(DEFAULT_PLAN).toBe('free');
  });
});
