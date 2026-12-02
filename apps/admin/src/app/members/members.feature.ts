import { createEntityAdapter, type EntityState } from '@ngrx/entity';
import { createFeature, createReducer, createSelector, on } from '@ngrx/store';
import { MEMBER_LIST_DEFAULT_LIMIT, type Member, type MemberListQuery } from '@omniboard/contracts';
import type { RequestStatus } from '../core/request-status';
import { MembersActions } from './members.actions';

export type MembersQuery = Omit<MemberListQuery, 'role' | 'q'> &
  Partial<Pick<MemberListQuery, 'role' | 'q'>>;

export interface MembersState extends EntityState<Member> {
  readonly query: MembersQuery;
  /** Number of members matching the filters on the server, not only on the current page. */
  readonly matchingCount: number;
  readonly status: RequestStatus;
  readonly errorMessage: string | null;
  readonly ownerCount: number | null;
  /** The member as before the optimistic role change, used to roll back on error. */
  readonly rollback: Readonly<Record<string, Member>>;
  readonly roleChangeError: string | null;
}

export const membersAdapter = createEntityAdapter<Member>({
  selectId: (member) => member.userId,
  sortComparer: false,
});

export const initialMembersQuery: MembersQuery = {
  page: 1,
  limit: MEMBER_LIST_DEFAULT_LIMIT,
  sort: 'name',
  order: 'asc',
};

export const initialMembersState: MembersState = membersAdapter.getInitialState({
  query: initialMembersQuery,
  matchingCount: 0,
  status: 'idle',
  errorMessage: null,
  ownerCount: null,
  rollback: {},
  roleChangeError: null,
});

function withoutKey(
  record: Readonly<Record<string, Member>>,
  key: string,
): Readonly<Record<string, Member>> {
  return Object.fromEntries(Object.entries(record).filter(([entry]) => entry !== key));
}

export const membersFeature = createFeature({
  name: 'members',
  reducer: createReducer(
    initialMembersState,
    on(MembersActions.opened, (state): MembersState => ({ ...state, status: 'loading' })),
    on(MembersActions.queryChanged, (state, { patch }): MembersState => {
      const resetsPage = Object.keys(patch).some((key) => key !== 'page' && key !== 'limit');
      const query = { ...state.query, ...(resetsPage ? { page: 1 } : {}), ...patch };
      return { ...state, query, status: 'loading', errorMessage: null };
    }),
    on(MembersActions.loadSucceeded, (state, { page }): MembersState =>
      membersAdapter.setAll([...page.items], {
        ...state,
        matchingCount: page.total,
        status: 'loaded',
        errorMessage: null,
      }),
    ),
    on(MembersActions.loadFailed, (state, { message }): MembersState => ({
      ...state,
      status: 'failed',
      errorMessage: message,
    })),
    on(MembersActions.ownerCountLoaded, (state, { count }): MembersState => ({
      ...state,
      ownerCount: count,
    })),
    on(MembersActions.roleChangeRequested, (state, { userId, optimistic }): MembersState => {
      const previous = state.entities[userId];
      if (previous === undefined) return state;
      return membersAdapter.updateOne(
        { id: userId, changes: optimistic },
        { ...state, rollback: { ...state.rollback, [userId]: previous }, roleChangeError: null },
      );
    }),
    on(MembersActions.roleChangeSucceeded, (state, { member }): MembersState =>
      membersAdapter.upsertOne(member, {
        ...state,
        rollback: withoutKey(state.rollback, member.userId),
      }),
    ),
    on(MembersActions.roleChangeFailed, (state, { userId, message }): MembersState => {
      const previous = state.rollback[userId];
      const restored = previous === undefined ? state : membersAdapter.upsertOne(previous, state);
      return {
        ...restored,
        rollback: withoutKey(state.rollback, userId),
        roleChangeError: message,
      };
    }),
    on(MembersActions.roleChangeErrorDismissed, (state): MembersState => ({
      ...state,
      roleChangeError: null,
    })),
  ),
  extraSelectors: ({ selectMembersState, selectQuery, selectMatchingCount }) => ({
    ...membersAdapter.getSelectors(selectMembersState),
    selectIsEmpty: createSelector(
      selectMembersState,
      (state) => state.status === 'loaded' && state.ids.length === 0,
    ),
    selectPageCount: createSelector(selectQuery, selectMatchingCount, (query, matching) =>
      Math.max(1, Math.ceil(matching / query.limit)),
    ),
  }),
});
