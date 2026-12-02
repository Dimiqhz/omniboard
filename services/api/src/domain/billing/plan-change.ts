import type { PlanDowngradeDetails } from '@omniboard/contracts';
import { InvalidPlanChangeError } from '../errors/invalid-plan-change.error.js';
import { PlanDowngradeBlockedError } from '../errors/plan-downgrade-blocked.error.js';
import { DEMO_PLAN_CATALOG } from './plan-catalog.js';
import type { Subscription } from './plan-quote.js';

export interface PlanUsage {
  readonly members: number;
  readonly pendingInvitations: number;
  /** Boards that are not archived. */
  readonly boards: number;
}

/**
 * Counts seats taken; a pending invitation holds a seat until it is accepted, revoked or expires.
 */
export function seatsInUse(usage: PlanUsage): number {
  return usage.members + usage.pendingInvitations;
}

export interface PlanChangeRequestInput {
  readonly current: Subscription;
  readonly requested: Subscription;
  readonly usage: PlanUsage;
}

function violationsOf(next: Subscription, usage: PlanUsage): PlanDowngradeDetails['violations'] {
  const { maxBoards } = DEMO_PLAN_CATALOG[next.plan];
  const violations: PlanDowngradeDetails['violations'] = [];
  if (maxBoards !== null && usage.boards > maxBoards) {
    violations.push({ resource: 'boards', limit: maxBoards, used: usage.boards });
  }
  if (seatsInUse(usage) > next.seats) {
    violations.push({ resource: 'seats', limit: next.seats, used: seatsInUse(usage) });
  }
  return violations;
}

/**
 * Returns the resulting subscription or an error: a free plan ignores the requested seats, a paid
 * plan takes 1 to its maximum. A change that leaves less room than is in use is refused entirely,
 * stating what to remove.
 */
export function resolvePlanChange(input: PlanChangeRequestInput): Subscription {
  const { current, requested, usage } = input;
  const { maxSeats, name } = DEMO_PLAN_CATALOG[requested.plan];
  const seats = requested.plan === 'free' ? maxSeats : requested.seats;
  if (seats > maxSeats) {
    throw new InvalidPlanChangeError(`Plan ${name} holds at most ${String(maxSeats)} seats.`);
  }
  if (requested.plan === current.plan && seats === current.seats) {
    throw new InvalidPlanChangeError('The plan and the seats are the same as now.');
  }
  const next: Subscription = { plan: requested.plan, seats };
  const violations = violationsOf(next, usage);
  if (violations.length > 0) throw new PlanDowngradeBlockedError(next.plan, violations);
  return next;
}
