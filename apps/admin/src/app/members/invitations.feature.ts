import { createEntityAdapter, type EntityState } from '@ngrx/entity';
import { createFeature, createReducer, on } from '@ngrx/store';
import type { Invitation } from '@omniboard/contracts';
import type { RequestStatus } from '../core/request-status';
import { InvitationsActions } from './invitations.actions';

/** Invitation token: shown once and not kept in the invitation list. */
export interface IssuedInvitation {
  readonly email: string;
  readonly token: string;
}

export interface InvitationsState extends EntityState<Invitation> {
  readonly status: RequestStatus;
  readonly isCreating: boolean;
  readonly issued: IssuedInvitation | null;
  readonly errorMessage: string | null;
}

export const invitationsAdapter = createEntityAdapter<Invitation>({
  sortComparer: (left, right) => right.createdAt.localeCompare(left.createdAt),
});

export const initialInvitationsState: InvitationsState = invitationsAdapter.getInitialState({
  status: 'idle',
  isCreating: false,
  issued: null,
  errorMessage: null,
});

export const invitationsFeature = createFeature({
  name: 'invitations',
  reducer: createReducer(
    initialInvitationsState,
    on(InvitationsActions.opened, (state): InvitationsState => ({ ...state, status: 'loading' })),
    on(InvitationsActions.loadSucceeded, (state, { invitations }): InvitationsState =>
      invitationsAdapter.setAll([...invitations], { ...state, status: 'loaded' }),
    ),
    on(InvitationsActions.loadFailed, (state, { message }): InvitationsState => ({
      ...state,
      status: 'failed',
      errorMessage: message,
    })),
    on(InvitationsActions.createRequested, (state): InvitationsState => ({
      ...state,
      isCreating: true,
      issued: null,
      errorMessage: null,
    })),
    on(InvitationsActions.createSucceeded, (state, { created }): InvitationsState =>
      invitationsAdapter.upsertOne(created.invitation, {
        ...state,
        isCreating: false,
        issued: { email: created.invitation.email, token: created.token },
      }),
    ),
    on(InvitationsActions.createFailed, (state, { message }): InvitationsState => ({
      ...state,
      isCreating: false,
      errorMessage: message,
    })),
    on(InvitationsActions.issuedLinkDismissed, (state): InvitationsState => ({
      ...state,
      issued: null,
    })),
    on(InvitationsActions.revokeSucceeded, (state, { invitationId }): InvitationsState =>
      invitationsAdapter.removeOne(invitationId, state),
    ),
    on(InvitationsActions.revokeFailed, (state, { message }): InvitationsState => ({
      ...state,
      errorMessage: message,
    })),
  ),
  extraSelectors: ({ selectInvitationsState }) =>
    invitationsAdapter.getSelectors(selectInvitationsState),
});
