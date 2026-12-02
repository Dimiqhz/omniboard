import { Injectable, inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { catchError, defer, map, of, switchMap, withLatestFrom, mergeMap } from 'rxjs';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import { describeApiError } from '../core/errors/describe-api-error';
import { MembersApi } from './members-api.service';
import { MembersActions } from './members.actions';
import { membersFeature } from './members.feature';

@Injectable()
export class MembersEffects {
  private readonly actions$ = inject(Actions);
  private readonly store = inject(Store);
  private readonly api = inject(MembersApi);
  private readonly organization = inject(CurrentOrganization);

  /** A new request cancels the previous one, so a stale response never reaches the table. */
  readonly load$ = createEffect(() =>
    this.actions$.pipe(
      ofType(MembersActions.opened, MembersActions.queryChanged),
      withLatestFrom(this.store.select(membersFeature.selectQuery)),
      switchMap(([, query]) =>
        defer(() => this.api.list(this.organization.require(), query)).pipe(
          map((page) => MembersActions.loadSucceeded({ page })),
          catchError((error: unknown) =>
            of(MembersActions.loadFailed({ message: describeApiError(error) })),
          ),
        ),
      ),
    ),
  );

  readonly loadOwnerCount$ = createEffect(() =>
    this.actions$.pipe(
      ofType(MembersActions.opened, MembersActions.roleChangeSucceeded),
      switchMap(() =>
        defer(() => this.api.countOwners(this.organization.require())).pipe(
          map((count) => MembersActions.ownerCountLoaded({ count })),
          catchError(() => of(MembersActions.ownerCountLoaded({ count: null }))),
        ),
      ),
    ),
  );

  /** Concurrent role changes are not limited: each one rolls back by its own `userId`. */
  readonly changeRole$ = createEffect(() =>
    this.actions$.pipe(
      ofType(MembersActions.roleChangeRequested),
      mergeMap(({ userId, change }) =>
        defer(() => this.api.changeRole(this.organization.require(), userId, change)).pipe(
          map((member) => MembersActions.roleChangeSucceeded({ member })),
          catchError((error: unknown) =>
            of(MembersActions.roleChangeFailed({ userId, message: describeApiError(error) })),
          ),
        ),
      ),
    ),
  );
}
