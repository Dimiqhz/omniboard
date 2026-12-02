import { createActionGroup, emptyProps, props } from '@ngrx/store';
import type { CiConnection, PipelinesResponse, PutCiConnectionRequest } from '@omniboard/contracts';
import type { ProjectOption } from '../analytics/project-option';

export const CiActions = createActionGroup({
  source: 'CI',
  events: {
    Opened: emptyProps(),
    /** The page was left; pipeline polling stops. */
    Closed: emptyProps(),
    'Projects Loaded': props<{ projects: readonly ProjectOption[] }>(),
    'Projects Load Failed': props<{ message: string }>(),
    'Project Changed': props<{ projectId: string }>(),
    'Connection Loaded': props<{ connection: CiConnection | null }>(),
    'Connection Load Failed': props<{ message: string }>(),
    'Connect Requested': props<{ request: PutCiConnectionRequest }>(),
    'Connect Succeeded': props<{ connection: CiConnection }>(),
    'Connect Failed': props<{ message: string }>(),
    'Refresh Requested': emptyProps(),
    'Runs Loaded': props<{ response: PipelinesResponse }>(),
    'Runs Load Failed': props<{ message: string }>(),
  },
});
