import type { BillingOverview, PlanOffer } from '@omniboard/contracts';
import { billingPeriodAt } from '../../domain/billing/billing-period.js';
import { DEMO_PLAN_CATALOG } from '../../domain/billing/plan-catalog.js';
import { boardLimitOf, seatLimitOf } from '../../domain/billing/plan-limits.js';
import type { BillingState } from './billing-directory.port.js';

function catalogOffers(): PlanOffer[] {
  return Object.values(DEMO_PLAN_CATALOG).map(
    ({ plan, name, seatPriceKopecks, maxBoards, maxSeats }) => ({
      plan,
      name,
      seatPriceKopecks,
      maxBoards,
      maxSeats,
    }),
  );
}

export function toBillingOverview(state: BillingState, now: Date): BillingOverview {
  const period = billingPeriodAt(state.billingPeriodStart, now);
  return {
    isDemo: true,
    plan: state.plan,
    seats: state.seatCount,
    period: { start: period.start.toISOString(), end: period.end.toISOString() },
    usage: {
      members: state.usage.members,
      pendingInvitations: state.usage.pendingInvitations,
      boards: state.usage.boards,
    },
    limits: {
      boards: boardLimitOf(state.plan),
      seats: seatLimitOf({ plan: state.plan, seatCount: state.seatCount }),
    },
    catalog: catalogOffers(),
  };
}
