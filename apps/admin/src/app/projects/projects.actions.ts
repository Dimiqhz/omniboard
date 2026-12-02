import { createActionGroup, emptyProps, props } from '@ngrx/store';
import type { ProjectSummary } from '@omniboard/contracts';

export const ProjectsActions = createActionGroup({
  source: 'Projects',
  events: {
    Opened: emptyProps(),
    'Load Succeeded': props<{ projects: readonly ProjectSummary[] }>(),
    'Load Failed': props<{ message: string }>(),
    'Create Requested': props<{ name: string; key: string }>(),
    'Create Succeeded': props<{ project: ProjectSummary }>(),
    'Create Failed': props<{ message: string }>(),
    'Create Dismissed': emptyProps(),
  },
});
