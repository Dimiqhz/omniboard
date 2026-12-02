import { createFeature, createReducer, createSelector, on } from '@ngrx/store';
import type { FlowReport, Role } from '@omniboard/contracts';
import type { RequestStatus } from '../core/request-status';
import { AnalyticsActions } from './analytics.actions';
import { DEFAULT_ANALYTICS_PERIOD, type AnalyticsPeriod } from './analytics-period';
import {
  buildAssigneeRows,
  buildCumulativeFlowChart,
  buildThroughputChart,
  buildWipRows,
  countCompleted,
} from './flow-series';
import type { ProjectOption } from './project-option';

export type TeamOption = Pick<Role, 'id' | 'name'>;

export interface AnalyticsState {
  readonly period: AnalyticsPeriod;
  readonly projectId: string | null;
  readonly roleId: string | null;
  readonly projects: readonly ProjectOption[];
  readonly projectsStatus: RequestStatus;
  readonly projectsError: string | null;
  readonly teams: readonly TeamOption[];
  readonly report: FlowReport | null;
  readonly reportStatus: RequestStatus;
  readonly reportError: string | null;
  readonly loadedAt: string | null;
  readonly previousCycleMedianHours: number | null;
}

export const initialAnalyticsState: AnalyticsState = {
  period: DEFAULT_ANALYTICS_PERIOD,
  projectId: null,
  roleId: null,
  projects: [],
  projectsStatus: 'idle',
  projectsError: null,
  teams: [],
  report: null,
  reportStatus: 'idle',
  reportError: null,
  loadedAt: null,
  previousCycleMedianHours: null,
};

export const analyticsFeature = createFeature({
  name: 'analytics',
  reducer: createReducer(
    initialAnalyticsState,
    on(AnalyticsActions.opened, (state): AnalyticsState => ({
      ...state,
      projectsStatus: 'loading',
      projectsError: null,
    })),
    on(AnalyticsActions.projectsLoaded, (state, { projects }): AnalyticsState => ({
      ...state,
      projects,
      projectsStatus: 'loaded',
      projectId: projects.some((project) => project.id === state.projectId)
        ? state.projectId
        : (projects[0]?.id ?? null),
    })),
    on(AnalyticsActions.projectsLoadFailed, (state, { message }): AnalyticsState => ({
      ...state,
      projectsStatus: 'failed',
      projectsError: message,
    })),
    on(AnalyticsActions.teamsLoaded, (state, { teams }): AnalyticsState => ({
      ...state,
      teams,
      roleId: teams.some((team) => team.id === state.roleId) ? state.roleId : null,
    })),
    on(AnalyticsActions.teamsLoadFailed, (state): AnalyticsState => ({
      ...state,
      teams: [],
      roleId: null,
    })),
    on(AnalyticsActions.periodChanged, (state, { period }): AnalyticsState => ({
      ...state,
      period,
    })),
    on(AnalyticsActions.projectChanged, (state, { projectId }): AnalyticsState => ({
      ...state,
      projectId,
    })),
    on(AnalyticsActions.teamChanged, (state, { roleId }): AnalyticsState => ({
      ...state,
      roleId,
    })),
    on(AnalyticsActions.reportRequested, (state): AnalyticsState => ({
      ...state,
      reportStatus: 'loading',
      reportError: null,
      previousCycleMedianHours: null,
    })),
    on(AnalyticsActions.reportLoaded, (state, { report, loadedAt }): AnalyticsState => ({
      ...state,
      report,
      loadedAt,
      reportStatus: 'loaded',
      reportError: null,
    })),
    on(AnalyticsActions.reportLoadFailed, (state, { message }): AnalyticsState => ({
      ...state,
      report: null,
      reportStatus: 'failed',
      reportError: message,
    })),
    on(AnalyticsActions.previousReportLoaded, (state, { report }): AnalyticsState => ({
      ...state,
      previousCycleMedianHours: report.cycleTime.medianHours,
    })),
  ),
  extraSelectors: ({ selectReport }) => ({
    selectThroughputChart: createSelector(selectReport, (report) =>
      report === null ? null : buildThroughputChart(report),
    ),
    selectCumulativeFlowChart: createSelector(selectReport, (report) =>
      report === null ? null : buildCumulativeFlowChart(report),
    ),
    selectWipRows: createSelector(selectReport, (report) =>
      report === null ? [] : buildWipRows(report),
    ),
    selectAssigneeRows: createSelector(selectReport, (report) =>
      report === null ? [] : buildAssigneeRows(report),
    ),
    selectHasNoCompletedCards: createSelector(
      selectReport,
      (report) => report !== null && countCompleted(report) === 0,
    ),
  }),
});
