import { createEntityAdapter, type EntityState } from '@ngrx/entity';
import { createFeature, createReducer, on } from '@ngrx/store';
import type { Role } from '@omniboard/contracts';
import type { RequestStatus } from '../core/request-status';
import { RolesActions } from './roles.actions';

export interface RolesState extends EntityState<Role> {
  readonly status: RequestStatus;
  readonly loadErrorMessage: string | null;
  /** A create, update or delete is in progress: buttons are disabled to prevent duplicates. */
  readonly isSaving: boolean;
  readonly saveErrorMessage: string | null;
  /** The last saved role; the page uses it to switch from a new role to the created one. */
  readonly savedRoleId: string | null;
}

export const rolesAdapter = createEntityAdapter<Role>({
  sortComparer: (left, right) => left.name.localeCompare(right.name, 'ru'),
});

export const initialRolesState: RolesState = rolesAdapter.getInitialState({
  status: 'idle',
  loadErrorMessage: null,
  isSaving: false,
  saveErrorMessage: null,
  savedRoleId: null,
});

const startSaving = (state: RolesState): RolesState => ({
  ...state,
  isSaving: true,
  saveErrorMessage: null,
  savedRoleId: null,
});

export const rolesFeature = createFeature({
  name: 'roles',
  reducer: createReducer(
    initialRolesState,
    on(RolesActions.opened, (state): RolesState => ({ ...state, status: 'loading' })),
    on(RolesActions.loadSucceeded, (state, { roles }): RolesState =>
      rolesAdapter.setAll([...roles], { ...state, status: 'loaded', loadErrorMessage: null }),
    ),
    on(RolesActions.loadFailed, (state, { message }): RolesState => ({
      ...state,
      status: 'failed',
      loadErrorMessage: message,
    })),
    on(
      RolesActions.createRequested,
      RolesActions.updateRequested,
      RolesActions.deleteRequested,
      startSaving,
    ),
    on(RolesActions.createSucceeded, RolesActions.updateSucceeded, (state, { role }): RolesState =>
      rolesAdapter.upsertOne(role, { ...state, isSaving: false, savedRoleId: role.id }),
    ),
    on(RolesActions.deleteSucceeded, (state, { roleId }): RolesState =>
      rolesAdapter.removeOne(roleId, { ...state, isSaving: false }),
    ),
    on(RolesActions.saveFailed, (state, { message }): RolesState => ({
      ...state,
      isSaving: false,
      saveErrorMessage: message,
    })),
    on(RolesActions.saveErrorDismissed, (state): RolesState => ({
      ...state,
      saveErrorMessage: null,
    })),
  ),
  extraSelectors: ({ selectRolesState }) => rolesAdapter.getSelectors(selectRolesState),
});
