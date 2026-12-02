import type { PlanUsage } from '../../domain/billing/plan-change.js';
import type { PlanUsageReader } from './plan-usage.port.js';

export async function readPlanUsage(
  reader: PlanUsageReader,
  organizationId: string,
  now: Date,
): Promise<PlanUsage> {
  const [members, pendingInvitations, boards] = await Promise.all([
    reader.countMembers(organizationId),
    reader.countPendingInvitations(organizationId, now),
    reader.countBoards(organizationId),
  ]);
  return { members, pendingInvitations, boards };
}
