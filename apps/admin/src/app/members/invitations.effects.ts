import { Injectable, inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, defer, exhaustMap, map, mergeMap, of, switchMap } from 'rxjs';
import { describeApiError } from '../core/errors/describe-api-error';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import { InvitationsApi } from './invitations-api.service';
import { InvitationsActions } from './invitations.actions';

@Injectable()
export class InvitationsEffects {
  private readonly actions$ = inject(Actions);
  private readonly api = inject(InvitationsApi);
  private readonly organization = inject(CurrentOrganization);

  readonly load$ = createEffect(() =>
    this.actions$.pipe(
      ofType(InvitationsActions.opened),
      switchMap(() =>
        defer(() => this.api.list(this.organization.require())).pipe(
          map((invitations) => InvitationsActions.loadSucceeded({ invitations })),
          catchError((error: unknown) =>
            of(InvitationsActions.loadFailed({ message: describeApiError(error) })),
          ),
        ),
      ),
    ),
  );

  /**
   * Clicks made while a request is in flight are ignored, so an invitation is not created twice.
   */
  readonly create$ = createEffect(() =>
    this.actions$.pipe(
      ofType(InvitationsActions.createRequested),
      exhaustMap(({ request }) =>
        defer(() => this.api.create(this.organization.require(), request)).pipe(
          map((created) => InvitationsActions.createSucceeded({ created })),
          catchError((error: unknown) =>
            of(InvitationsActions.createFailed({ message: describeApiError(error) })),
          ),
        ),
      ),
    ),
  );

  readonly revoke$ = createEffect(() =>
    this.actions$.pipe(
      ofType(InvitationsActions.revokeRequested),
      mergeMap(({ invitationId }) =>
        defer(() => this.api.revoke(this.organization.require(), invitationId)).pipe(
          map(() => InvitationsActions.revokeSucceeded({ invitationId })),
          catchError((error: unknown) =>
            of(InvitationsActions.revokeFailed({ message: describeApiError(error) })),
          ),
        ),
      ),
    ),
  );
}
