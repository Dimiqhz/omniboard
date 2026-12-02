import { createFeature, createReducer, on } from '@ngrx/store';
import type { ProjectSummary } from '@omniboard/contracts';
import type { RequestStatus } from '../core/request-status';
import { ProjectsActions } from './projects.actions';

export interface ProjectsState {
  readonly projects: readonly ProjectSummary[];
  readonly status: RequestStatus;
  readonly loadError: string | null;
  readonly isCreating: boolean;
  readonly createError: string | null;
  readonly created: ProjectSummary | null;
}

export const initialProjectsState: ProjectsState = {
  projects: [],
  status: 'idle',
  loadError: null,
  isCreating: false,
  createError: null,
  created: null,
};

function byName(first: ProjectSummary, second: ProjectSummary): number {
  return first.name.localeCompare(second.name, 'ru');
}

export const projectsFeature = createFeature({
  name: 'projects',
  reducer: createReducer(
    initialProjectsState,
    on(ProjectsActions.opened, (): ProjectsState => ({
      ...initialProjectsState,
      status: 'loading',
    })),
    on(ProjectsActions.loadSucceeded, (state, { projects }): ProjectsState => ({
      ...state,
      projects: [...projects].sort(byName),
      status: 'loaded',
      loadError: null,
    })),
    on(ProjectsActions.loadFailed, (state, { message }): ProjectsState => ({
      ...state,
      status: 'failed',
      loadError: message,
    })),
    on(ProjectsActions.createRequested, (state): ProjectsState => ({
      ...state,
      isCreating: true,
      createError: null,
      created: null,
    })),
    on(ProjectsActions.createSucceeded, (state, { project }): ProjectsState => ({
      ...state,
      projects: [...state.projects, project].sort(byName),
      isCreating: false,
      created: project,
    })),
    on(ProjectsActions.createFailed, (state, { message }): ProjectsState => ({
      ...state,
      isCreating: false,
      createError: message,
    })),
    on(ProjectsActions.createDismissed, (state): ProjectsState => ({ ...state, created: null })),
  ),
});
