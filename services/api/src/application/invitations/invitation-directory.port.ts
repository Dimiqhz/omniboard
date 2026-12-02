import type { Invitation } from '@omniboard/contracts';

export interface InvitationDirectory {
  /** Invitations not expired at `now`, newest first; never includes the token or its hash. */
  listPending(organizationId: string, now: Date): Promise<readonly Invitation[]>;
}

export const INVITATION_DIRECTORY = Symbol('INVITATION_DIRECTORY');
