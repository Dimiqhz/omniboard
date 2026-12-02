import type { CreateInvitationRequest, CreatedInvitation, Invitation } from '@omniboard/contracts';
import { createActionGroup, emptyProps, props } from '@ngrx/store';

export const InvitationsActions = createActionGroup({
  source: 'Invitations',
  events: {
    Opened: emptyProps(),
    'Load Succeeded': props<{ invitations: readonly Invitation[] }>(),
    'Load Failed': props<{ message: string }>(),
    'Create Requested': props<{ request: CreateInvitationRequest }>(),
    'Create Succeeded': props<{ created: CreatedInvitation }>(),
    'Create Failed': props<{ message: string }>(),
    'Issued Link Dismissed': emptyProps(),
    'Revoke Requested': props<{ invitationId: string }>(),
    'Revoke Succeeded': props<{ invitationId: string }>(),
    'Revoke Failed': props<{ message: string }>(),
  },
});
