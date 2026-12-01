import type { AssigneeMembership } from '../cards/assignee-membership.port.js';

/** In-memory organization membership per board that records every lookup. */
export class InMemoryAssigneeMembership implements AssigneeMembership {
  private readonly members = new Set<string>();
  readonly lookups: { boardId: string; userId: string }[] = [];

  allow(boardId: string, userId: string): void {
    this.members.add(`${boardId}:${userId}`);
  }

  isMemberOfBoardOrganization(boardId: string, userId: string): Promise<boolean> {
    this.lookups.push({ boardId, userId });
    return Promise.resolve(this.members.has(`${boardId}:${userId}`));
  }
}
