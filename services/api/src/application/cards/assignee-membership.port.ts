export interface AssigneeMembership {
  /** Whether the user is a member of the organization that owns the board. */
  isMemberOfBoardOrganization(boardId: string, userId: string): Promise<boolean>;
}

export const ASSIGNEE_MEMBERSHIP = Symbol('ASSIGNEE_MEMBERSHIP');
