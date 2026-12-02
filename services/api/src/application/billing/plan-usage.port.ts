import type { OrganizationPlanRecord } from './organization-plan.js';

export interface OrganizationPlanReader {
  /** Returns `null` when the organization does not exist. */
  find(organizationId: string): Promise<OrganizationPlanRecord | null>;
}

export interface SeatUsageReader {
  countMembers(organizationId: string): Promise<number>;

  /** Counts invitations not expired at `now`; each holds a seat until accepted or revoked. */
  countPendingInvitations(organizationId: string, now: Date): Promise<number>;
}

export interface BoardUsageReader {
  /** Number of non-archived boards of the organization. */
  countBoards(organizationId: string): Promise<number>;
}

export interface PlanUsageReader extends SeatUsageReader, BoardUsageReader {}
