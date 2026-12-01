import { AssigneeNotMemberError } from '../../domain/errors/assignee-not-member.error.js';
import type { AssigneeMembership } from './assignee-membership.port.js';

/**
 * Checks that the assignee belongs to the board's organization; `undefined` (not sent) and `null`
 * (clear) pass. Must run before the transaction opens, since it reads through its own connection.
 */
export async function assertAssigneeAllowed(
  membership: AssigneeMembership,
  boardId: string,
  assigneeId: string | null | undefined,
): Promise<void> {
  if (assigneeId === undefined || assigneeId === null) return;
  if (!(await membership.isMemberOfBoardOrganization(boardId, assigneeId))) {
    throw new AssigneeNotMemberError('Assignee is not a member of the board organization.');
  }
}
