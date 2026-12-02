import { Injectable, inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, defer, exhaustMap, map, of, switchMap, type Observable } from 'rxjs';
import { describeApiError } from '../core/errors/describe-api-error';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import { RolesApi } from './roles-api.service';
import { RolesActions } from './roles.actions';

type SaveFailed = ReturnType<typeof RolesActions.saveFailed>;

@Injectable()
export class RolesEffects {
  private readonly actions$ = inject(Actions);
  private readonly api = inject(RolesApi);
  private readonly organization = inject(CurrentOrganization);

  readonly load$ = createEffect(() =>
    this.actions$.pipe(
      ofType(RolesActions.opened),
      switchMap(() =>
        defer(() => this.api.list(this.organization.require())).pipe(
          map((roles) => RolesActions.loadSucceeded({ roles })),
          catchError((error: unknown) =>
            of(RolesActions.loadFailed({ message: describeApiError(error) })),
          ),
        ),
      ),
    ),
  );

  /** Only one save runs at a time; clicks made before it returns are ignored. */
  readonly create$ = createEffect(() =>
    this.actions$.pipe(
      ofType(RolesActions.createRequested),
      exhaustMap(({ request }) =>
        defer(() => this.api.create(this.organization.require(), request)).pipe(
          map((role) => RolesActions.createSucceeded({ role })),
          catchError(this.toSaveFailed),
        ),
      ),
    ),
  );

  readonly update$ = createEffect(() =>
    this.actions$.pipe(
      ofType(RolesActions.updateRequested),
      exhaustMap(({ roleId, request }) =>
        defer(() => this.api.update(this.organization.require(), roleId, request)).pipe(
          map((role) => RolesActions.updateSucceeded({ role })),
          catchError(this.toSaveFailed),
        ),
      ),
    ),
  );

  readonly delete$ = createEffect(() =>
    this.actions$.pipe(
      ofType(RolesActions.deleteRequested),
      exhaustMap(({ roleId }) =>
        defer(() => this.api.delete(this.organization.require(), roleId)).pipe(
          map(() => RolesActions.deleteSucceeded({ roleId })),
          catchError(this.toSaveFailed),
        ),
      ),
    ),
  );

  private readonly toSaveFailed = (error: unknown): Observable<SaveFailed> =>
    of(RolesActions.saveFailed({ message: describeApiError(error) }));
}
