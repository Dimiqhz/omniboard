import { describe, expect, it } from 'vitest';
import { PlanLimitExceededError } from '../errors/plan-limit-exceeded.error.js';
import { assertWithinPlanLimit, boardLimitOf, seatLimitOf } from './plan-limits.js';

describe('assertWithinPlanLimit', () => {
  it('lets the last board of the plan through', () => {
    expect(() => {
      assertWithinPlanLimit({ plan: 'free', seatCount: 5, resource: 'boards', used: 2 });
    }).not.toThrow();
  });

  it('refuses a board beyond the limit and names resource, limit and plan', () => {
    const attempt = () => {
      assertWithinPlanLimit({ plan: 'free', seatCount: 5, resource: 'boards', used: 3 });
    };

    expect(attempt).toThrow(PlanLimitExceededError);
    try {
      attempt();
    } catch (error) {
      expect(error).toMatchObject({
        code: 'PLAN_LIMIT_EXCEEDED',
        resource: 'boards',
        limit: 3,
        plan: 'free',
      });
    }
  });

  it('never refuses a board on a plan without a board limit', () => {
    expect(() => {
      assertWithinPlanLimit({ plan: 'business', seatCount: 10, resource: 'boards', used: 100_000 });
    }).not.toThrow();
  });

  it('refuses a seat beyond the seats held, not those of the plan', () => {
    const attempt = () => {
      assertWithinPlanLimit({ plan: 'team', seatCount: 10, resource: 'seats', used: 10 });
    };

    expect(attempt).toThrow(PlanLimitExceededError);
    expect(() => {
      assertWithinPlanLimit({ plan: 'team', seatCount: 10, resource: 'seats', used: 9 });
    }).not.toThrow();
  });

  it('cannot be talked past the plan by a stored seat count above its maximum', () => {
    expect(seatLimitOf({ plan: 'free', seatCount: 500 })).toBe(5);
  });
});

describe('boardLimitOf', () => {
  it.each([
    ['free', 3],
    ['team', 20],
    ['business', null],
  ] as const)('is %s → %s', (plan, limit) => {
    expect(boardLimitOf(plan)).toBe(limit);
  });
});
