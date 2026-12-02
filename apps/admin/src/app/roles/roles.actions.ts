import type { CreateRoleRequest, Role, UpdateRoleRequest } from '@omniboard/contracts';
import { createActionGroup, emptyProps, props } from '@ngrx/store';

export const RolesActions = createActionGroup({
  source: 'Roles',
  events: {
    Opened: emptyProps(),
    'Load Succeeded': props<{ roles: readonly Role[] }>(),
    'Load Failed': props<{ message: string }>(),
    'Create Requested': props<{ request: CreateRoleRequest }>(),
    'Create Succeeded': props<{ role: Role }>(),
    'Update Requested': props<{ roleId: string; request: UpdateRoleRequest }>(),
    'Update Succeeded': props<{ role: Role }>(),
    'Delete Requested': props<{ roleId: string }>(),
    'Delete Succeeded': props<{ roleId: string }>(),
    'Save Failed': props<{ message: string }>(),
    'Save Error Dismissed': emptyProps(),
  },
});
