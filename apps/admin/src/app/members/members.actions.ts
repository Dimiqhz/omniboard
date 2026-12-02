import type {
  Member,
  MemberListQuery,
  MemberPage,
  UpdateMemberRequest,
} from '@omniboard/contracts';
import { createActionGroup, emptyProps, props } from '@ngrx/store';

export type MemberQueryPatch = Partial<
  Pick<MemberListQuery, 'page' | 'limit' | 'sort' | 'order' | 'role' | 'q'>
>;

export const MembersActions = createActionGroup({
  source: 'Members',
  events: {
    Opened: emptyProps(),
    'Query Changed': props<{ patch: MemberQueryPatch }>(),
    'Load Succeeded': props<{ page: MemberPage }>(),
    'Load Failed': props<{ message: string }>(),
    'Owner Count Loaded': props<{ count: number | null }>(),
    'Role Change Requested': props<{
      userId: string;
      change: UpdateMemberRequest;
      /** What the table shows until the server responds. */
      optimistic: Pick<Member, 'role' | 'customRole'>;
    }>(),
    'Role Change Succeeded': props<{ member: Member }>(),
    'Role Change Failed': props<{ userId: string; message: string }>(),
    'Role Change Error Dismissed': emptyProps(),
  },
});
