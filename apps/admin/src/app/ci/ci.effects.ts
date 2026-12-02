import { Injectable, inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store, type Action } from '@ngrx/store';
import {
  EMPTY,
  catchError,
  defer,
  distinctUntilChanged,
  exhaustMap,
  map,
  of,
  startWith,
  switchMap,
  takeUntil,
  timer,
  withLatestFrom,
  type Observable,
} from 'rxjs';
import { describeApiError } from '../core/errors/describe-api-error';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import { CiApi } from './ci-api.service';
import { CiActions } from './ci.actions';
import { ciFeature } from './ci.feature';

export const CI_POLL_INTERVAL_MS = 30_000;

@Injectable()
export class CiEffects {
  private readonly actions$ = inject(Actions);
  private readonly store = inject(Store);
  private readonly api = inject(CiApi);
  private readonly organization = inject(CurrentOrganization);

  readonly loadProjects$ = createEffect(() =>
    this.actions$.pipe(
      ofType(CiActions.opened),
      switchMap(() =>
        defer(() => this.api.projects(this.organization.require())).pipe(
          map((projects) => CiActions.projectsLoaded({ projects })),
          catchError((error: unknown) =>
            of(CiActions.projectsLoadFailed({ message: describeApiError(error) })),
          ),
        ),
      ),
    ),
  );

  /** Loads the repository connection when a project is selected. */
  readonly loadConnection$ = createEffect(() =>
    this.actions$.pipe(
      ofType(CiActions.projectsLoaded, CiActions.projectChanged),
      withLatestFrom(this.store.select(ciFeature.selectProjectId)),
      switchMap(([, projectId]) =>
        projectId === null
          ? EMPTY
          : this.api.connection(projectId).pipe(
              map((connection) => CiActions.connectionLoaded({ connection })),
              catchError((error: unknown) =>
                of(CiActions.connectionLoadFailed({ message: describeApiError(error) })),
              ),
            ),
      ),
    ),
  );

  readonly connect$ = createEffect(() =>
    this.actions$.pipe(
      ofType(CiActions.connectRequested),
      withLatestFrom(this.store.select(ciFeature.selectProjectId)),
      exhaustMap(([{ request }, projectId]) =>
        projectId === null
          ? EMPTY
          : this.api.connect(projectId, request).pipe(
              map((connection) => CiActions.connectSucceeded({ connection })),
              catchError((error: unknown) =>
                of(CiActions.connectFailed({ message: describeApiError(error) })),
              ),
            ),
      ),
    ),
  );

  /**
   * Polls only between `opened` and `closed` while the project has a repository; changing project
   * or disconnecting cancels the in-flight request and timer.
   */
  readonly pollRuns$ = createEffect(() =>
    this.actions$.pipe(
      ofType(CiActions.opened),
      switchMap(() =>
        this.store.select(ciFeature.selectPollingProjectId).pipe(
          distinctUntilChanged(),
          switchMap((projectId) => (projectId === null ? EMPTY : this.pollRuns(projectId))),
          takeUntil(this.actions$.pipe(ofType(CiActions.closed))),
        ),
      ),
    ),
  );

  /**
   * Polls immediately and then every 30 seconds; manual refresh or a new connection fetches at once
   * and restarts the interval. A request error does not stop polling.
   */
  private pollRuns(projectId: string): Observable<Action> {
    return this.actions$.pipe(
      ofType(CiActions.refreshRequested, CiActions.connectSucceeded),
      startWith(null),
      switchMap(() => timer(0, CI_POLL_INTERVAL_MS)),
      switchMap(() =>
        defer(() => this.api.pipelines(projectId)).pipe(
          map((response) => CiActions.runsLoaded({ response })),
          catchError((error: unknown) =>
            of(CiActions.runsLoadFailed({ message: describeApiError(error) })),
          ),
        ),
      ),
    );
  }
}
