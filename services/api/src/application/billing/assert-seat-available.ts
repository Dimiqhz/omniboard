import { assertWithinPlanLimit } from '../../domain/billing/plan-limits.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import type { OrganizationPlanReader, SeatUsageReader } from './plan-usage.port.js';

export interface SeatCheckRepositories {
  readonly plans: OrganizationPlanReader;
  readonly seats: SeatUsageReader;
}

export interface SeatCheckOptions {
  readonly now: Date;
  /** The new invitation replaces a pending one to the same email, so it takes no extra seat. */
  readonly isReplacingPendingInvitation: boolean;
}

/**
 * Allows one more member or invitation, or throws `PlanLimitExceededError`. Call it holding the
 * organization lock, in the same transaction as the write that takes the seat.
 */
export async function assertSeatAvailable(
  repositories: SeatCheckRepositories,
  organizationId: string,
  options: SeatCheckOptions,
): Promise<void> {
  const plan = await repositories.plans.find(organizationId);
  if (plan === null) throw new NotFoundError('Organization does not exist.');
  const [members, pending] = await Promise.all([
    repositories.seats.countMembers(organizationId),
    repositories.seats.countPendingInvitations(organizationId, options.now),
  ]);
  const replaced = options.isReplacingPendingInvitation ? 1 : 0;
  assertWithinPlanLimit({
    plan: plan.plan,
    seatCount: plan.seatCount,
    resource: 'seats',
    used: members + pending - replaced,
  });
}
