import type { BillingPlan } from '@omniboard/contracts';

export interface PlanDefinition {
  readonly plan: BillingPlan;
  readonly name: string;
  /** Price of one seat per billing period, in whole kopecks. */
  readonly seatPriceKopecks: number;
  /** `null` means boards are not limited. */
  readonly maxBoards: number | null;
  /** Maximum seats of the plan; a free plan has exactly this many. */
  readonly maxSeats: number;
}

const KOPECKS_PER_RUBLE = 100;

/**
 * Demo catalog with invented prices and limits (there is no payment gateway); the single source of
 * these values.
 */
export const DEMO_PLAN_CATALOG: Readonly<Record<BillingPlan, PlanDefinition>> = {
  free: {
    plan: 'free',
    name: 'Free',
    seatPriceKopecks: 0,
    maxBoards: 3,
    maxSeats: 5,
  },
  team: {
    plan: 'team',
    name: 'Team',
    seatPriceKopecks: 690 * KOPECKS_PER_RUBLE,
    maxBoards: 20,
    maxSeats: 50,
  },
  business: {
    plan: 'business',
    name: 'Business',
    seatPriceKopecks: 1_290 * KOPECKS_PER_RUBLE,
    maxBoards: null,
    maxSeats: 500,
  },
};

/** The plan every new organization starts on. */
export const DEFAULT_PLAN: BillingPlan = 'free';
