import { createFeature, createReducer, createSelector, on } from '@ngrx/store';
import {
  PIPELINE_STATUSES,
  type CiConnection,
  type PipelineRun,
  type PipelineSource,
  type PipelineStatus,
} from '@omniboard/contracts';
import type { ProjectOption } from '../analytics/project-option';
import type { RequestStatus } from '../core/request-status';
import { CiActions } from './ci.actions';

export interface CiState {
  readonly projects: readonly ProjectOption[];
  readonly projectsStatus: RequestStatus;
  readonly projectsError: string | null;
  readonly projectId: string | null;
  readonly connection: CiConnection | null;
  readonly connectionStatus: RequestStatus;
  readonly connectionError: string | null;
  readonly runs: readonly PipelineRun[];
  readonly source: PipelineSource | null;
  readonly fetchedAt: string | null;
  readonly runsStatus: RequestStatus;
  readonly runsError: string | null;
}

export const initialCiState: CiState = {
  projects: [],
  projectsStatus: 'idle',
  projectsError: null,
  projectId: null,
  connection: null,
  connectionStatus: 'idle',
  connectionError: null,
  runs: [],
  source: null,
  fetchedAt: null,
  runsStatus: 'idle',
  runsError: null,
};

export interface StatusCount {
  readonly status: PipelineStatus;
  readonly count: number;
}

/** Clears runs so those of another repository or project are not shown while new ones load. */
const withoutRuns = {
  runs: [],
  source: null,
  fetchedAt: null,
  runsStatus: 'idle',
  runsError: null,
} as const satisfies Partial<CiState>;

export const ciFeature = createFeature({
  name: 'ci',
  reducer: createReducer(
    initialCiState,
    on(CiActions.opened, (): CiState => ({ ...initialCiState, projectsStatus: 'loading' })),
    on(CiActions.projectsLoaded, (state, { projects }): CiState => {
      const projectId = projects.some((project) => project.id === state.projectId)
        ? state.projectId
        : (projects[0]?.id ?? null);
      return {
        ...state,
        projects,
        projectsStatus: 'loaded',
        projectId,
        connectionStatus: projectId === null ? 'idle' : 'loading',
      };
    }),
    on(CiActions.projectsLoadFailed, (state, { message }): CiState => ({
      ...state,
      projectsStatus: 'failed',
      projectsError: message,
    })),
    on(CiActions.projectChanged, (state, { projectId }): CiState => ({
      ...state,
      ...withoutRuns,
      projectId,
      connection: null,
      connectionStatus: 'loading',
      connectionError: null,
    })),
    on(CiActions.connectionLoaded, (state, { connection }): CiState => ({
      ...state,
      connection,
      connectionStatus: 'loaded',
      runsStatus: connection === null ? 'idle' : 'loading',
    })),
    on(CiActions.connectionLoadFailed, (state, { message }): CiState => ({
      ...state,
      connectionStatus: 'failed',
      connectionError: message,
    })),
    on(CiActions.connectSucceeded, (state, { connection }): CiState => ({
      ...state,
      ...withoutRuns,
      connection,
      connectionStatus: 'loaded',
      runsStatus: 'loading',
    })),
    on(CiActions.refreshRequested, (state): CiState => ({
      ...state,
      runsStatus: 'loading',
      runsError: null,
    })),
    on(CiActions.runsLoaded, (state, { response }): CiState => ({
      ...state,
      runs: response.runs,
      source: response.source,
      fetchedAt: response.fetchedAt,
      runsStatus: 'loaded',
      runsError: null,
    })),
    on(CiActions.runsLoadFailed, (state, { message }): CiState => ({
      ...state,
      runsStatus: 'failed',
      runsError: message,
    })),
  ),
  extraSelectors: ({ selectProjectId, selectConnection, selectConnectionStatus, selectRuns }) => {
    const selectPollingProjectId = createSelector(
      selectProjectId,
      selectConnection,
      selectConnectionStatus,
      (projectId, connection, status) =>
        status === 'loaded' && connection !== null ? projectId : null,
    );
    const selectStatusCounts = createSelector(selectRuns, (runs): readonly StatusCount[] =>
      PIPELINE_STATUSES.map((status) => ({
        status,
        count: runs.filter((run) => run.status === status).length,
      })).filter(({ count }) => count > 0),
    );
    return { selectPollingProjectId, selectStatusCounts };
  },
});
