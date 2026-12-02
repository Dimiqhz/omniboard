import { Injectable, inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import type { AnalyticsFlowQuery } from '@omniboard/contracts';
import {
  catchError,
  combineLatest,
  concat,
  debounceTime,
  defer,
  distinctUntilChanged,
  filter,
  map,
  merge,
  of,
  switchMap,
  withLatestFrom,
  type Observable,
} from 'rxjs';
import { describeApiError } from '../core/errors/describe-api-error';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import { RolesApi } from '../roles/roles-api.service';
import { AnalyticsApi } from './analytics-api.service';
import { ANALYTICS_NOW } from './analytics-now.token';
import { periodRange, previousPeriodRange, type AnalyticsPeriod } from './analytics-period';
import { AnalyticsActions } from './analytics.actions';
import { analyticsFeature } from './analytics.feature';

export const ANALYTICS_FILTER_DEBOUNCE_MS = 300;

interface AnalyticsFilters {
  readonly period: AnalyticsPeriod;
  readonly projectId: string;
  readonly roleId: string | null;
}

type FlowRange = (period: AnalyticsPeriod, today: Date) => { from: string; to: string };

function sameFilters(left: AnalyticsFilters, right: AnalyticsFilters): boolean {
  return (
    left.period === right.period &&
    left.projectId === right.projectId &&
    left.roleId === right.roleId
  );
}

@Injectable()
export class AnalyticsEffects {
  private readonly actions$ = inject(Actions);
  private readonly store = inject(Store);
  private readonly api = inject(AnalyticsApi);
  private readonly rolesApi = inject(RolesApi);
  private readonly organization = inject(CurrentOrganization);
  private readonly now = inject(ANALYTICS_NOW);

  readonly loadProjects$ = createEffect(() =>
    this.actions$.pipe(
      ofType(AnalyticsActions.opened),
      switchMap(() =>
        defer(() => this.api.projects(this.organization.require())).pipe(
          map((projects) => AnalyticsActions.projectsLoaded({ projects })),
          catchError((error: unknown) =>
            of(AnalyticsActions.projectsLoadFailed({ message: describeApiError(error) })),
          ),
        ),
      ),
    ),
  );

  readonly loadTeams$ = createEffect(() =>
    this.actions$.pipe(
      ofType(AnalyticsActions.opened),
      switchMap(() =>
        defer(() => this.rolesApi.list(this.organization.require())).pipe(
          map((roles) =>
            AnalyticsActions.teamsLoaded({
              teams: roles.map(({ id, name }) => ({ id, name })),
            }),
          ),
          catchError(() => of(AnalyticsActions.teamsLoadFailed())),
        ),
      ),
    ),
  );

  /**
   * Debounces filter changes into one request, ignores unchanged values and cancels the in-flight
   * request via `switchMap` so stale responses cannot overwrite newer ones.
   */
  readonly loadReport$ = createEffect(() =>
    this.requests(periodRange).pipe(
      switchMap((query) =>
        concat(
          of(AnalyticsActions.reportRequested()),
          defer(() => this.api.flow(this.organization.require(), query)).pipe(
            map((report) =>
              AnalyticsActions.reportLoaded({
                report,
                loadedAt: this.now().toISOString(),
              }),
            ),
            catchError((error: unknown) =>
              of(AnalyticsActions.reportLoadFailed({ message: describeApiError(error) })),
            ),
          ),
        ),
      ),
    ),
  );

  /**
   * Loads the previous period separately so it never blocks the main report; if it is pending or
   * fails, the cycle time card shows no comparison.
   */
  readonly loadPreviousReport$ = createEffect(() =>
    this.requests(previousPeriodRange).pipe(
      switchMap((query) =>
        defer(() => this.api.flow(this.organization.require(), query)).pipe(
          map((report) => AnalyticsActions.previousReportLoaded({ report })),
          catchError(() => of(AnalyticsActions.previousReportLoadFailed())),
        ),
      ),
    ),
  );

  private requests(range: FlowRange): Observable<AnalyticsFlowQuery> {
    const filters$ = combineLatest([
      this.store.select(analyticsFeature.selectPeriod),
      this.store.select(analyticsFeature.selectProjectId),
      this.store.select(analyticsFeature.selectRoleId),
    ]).pipe(
      map(([period, projectId, roleId]) => ({ period, projectId, roleId })),
      filter((filters): filters is AnalyticsFilters => filters.projectId !== null),
    );
    const changed$ = filters$.pipe(
      debounceTime(ANALYTICS_FILTER_DEBOUNCE_MS),
      distinctUntilChanged(sameFilters),
    );
    const retried$ = this.actions$.pipe(
      ofType(AnalyticsActions.retryRequested),
      withLatestFrom(filters$),
      map(([, filters]) => filters),
    );
    return merge(changed$, retried$).pipe(
      map((filters): AnalyticsFlowQuery => {
        const { from, to } = range(filters.period, this.now());
        return filters.roleId === null
          ? { projectId: filters.projectId, from, to }
          : { projectId: filters.projectId, from, to, roleId: filters.roleId };
      }),
    );
  }
}
