import { describe, expect, it } from 'vitest';
import { InvalidPlanChangeError } from '../errors/invalid-plan-change.error.js';
import { PlanDowngradeBlockedError } from '../errors/plan-downgrade-blocked.error.js';
import { resolvePlanChange, seatsInUse, type PlanUsage } from './plan-change.js';

const SMALL_USAGE: PlanUsage = { members: 2, pendingInvitations: 1, boards: 2 };

function blockedBy(attempt: () => unknown): PlanDowngradeBlockedError {
  try {
    attempt();
  } catch (error) {
    if (error instanceof PlanDowngradeBlockedError) return error;
    throw error;
  }
  throw new Error('Expected PlanDowngradeBlockedError');
}

describe('seatsInUse', () => {
  it('counts members and pending invitations', () => {
    expect(seatsInUse(SMALL_USAGE)).toBe(3);
  });
});

describe('resolvePlanChange', () => {
  it('accepts a move to a paid plan with the seats asked for', () => {
    const next = resolvePlanChange({
      current: { plan: 'free', seats: 5 },
      requested: { plan: 'team', seats: 12 },
      usage: SMALL_USAGE,
    });

    expect(next).toEqual({ plan: 'team', seats: 12 });
  });

  it('gives the free plan its own seats whatever number was asked for', () => {
    const next = resolvePlanChange({
      current: { plan: 'team', seats: 12 },
      requested: { plan: 'free', seats: 1 },
      usage: SMALL_USAGE,
    });

    expect(next).toEqual({ plan: 'free', seats: 5 });
  });

  it('refuses more seats than the plan holds', () => {
    expect(() =>
      resolvePlanChange({
        current: { plan: 'free', seats: 5 },
        requested: { plan: 'team', seats: 51 },
        usage: SMALL_USAGE,
      }),
    ).toThrow(InvalidPlanChangeError);
  });

  it('refuses a change to what the organization already has', () => {
    expect(() =>
      resolvePlanChange({
        current: { plan: 'team', seats: 10 },
        requested: { plan: 'team', seats: 10 },
        usage: SMALL_USAGE,
      }),
    ).toThrow(InvalidPlanChangeError);
  });

  it('allows changing only the seats of the same plan', () => {
    const next = resolvePlanChange({
      current: { plan: 'team', seats: 10 },
      requested: { plan: 'team', seats: 11 },
      usage: SMALL_USAGE,
    });

    expect(next).toEqual({ plan: 'team', seats: 11 });
  });

  it('blocks a downgrade below the boards in use and says how many are over', () => {
    const error = blockedBy(() =>
      resolvePlanChange({
        current: { plan: 'team', seats: 10 },
        requested: { plan: 'free', seats: 5 },
        usage: { members: 2, pendingInvitations: 0, boards: 7 },
      }),
    );

    expect(error.plan).toBe('free');
    expect(error.violations).toEqual([{ resource: 'boards', limit: 3, used: 7 }]);
  });

  it('blocks seats below members plus pending invitations', () => {
    const error = blockedBy(() =>
      resolvePlanChange({
        current: { plan: 'team', seats: 10 },
        requested: { plan: 'team', seats: 3 },
        usage: { members: 3, pendingInvitations: 2, boards: 1 },
      }),
    );

    expect(error.violations).toEqual([{ resource: 'seats', limit: 3, used: 5 }]);
  });

  it('reports every resource that does not fit, not only the first', () => {
    const error = blockedBy(() =>
      resolvePlanChange({
        current: { plan: 'business', seats: 100 },
        requested: { plan: 'free', seats: 5 },
        usage: { members: 8, pendingInvitations: 1, boards: 30 },
      }),
    );

    expect(error.violations).toEqual([
      { resource: 'boards', limit: 3, used: 30 },
      { resource: 'seats', limit: 5, used: 9 },
    ]);
  });

  it('lets the usage equal the new limits', () => {
    const next = resolvePlanChange({
      current: { plan: 'team', seats: 10 },
      requested: { plan: 'free', seats: 5 },
      usage: { members: 4, pendingInvitations: 1, boards: 3 },
    });

    expect(next).toEqual({ plan: 'free', seats: 5 });
  });
});
