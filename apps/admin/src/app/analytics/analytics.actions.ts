import { createActionGroup, emptyProps, props } from '@ngrx/store';
import type { FlowReport, Role } from '@omniboard/contracts';
import type { AnalyticsPeriod } from './analytics-period';
import type { ProjectOption } from './project-option';

export const AnalyticsActions = createActionGroup({
  source: 'Analytics',
  events: {
    Opened: emptyProps(),
    'Projects Loaded': props<{ projects: readonly ProjectOption[] }>(),
    'Projects Load Failed': props<{ message: string }>(),
    'Teams Loaded': props<{ teams: readonly Pick<Role, 'id' | 'name'>[] }>(),
    'Teams Load Failed': emptyProps(),
    'Period Changed': props<{ period: AnalyticsPeriod }>(),
    'Project Changed': props<{ projectId: string }>(),
    'Team Changed': props<{ roleId: string | null }>(),
    'Report Requested': emptyProps(),
    'Report Loaded': props<{ report: FlowReport; loadedAt: string }>(),
    'Report Load Failed': props<{ message: string }>(),
    'Previous Report Loaded': props<{ report: FlowReport }>(),
    'Previous Report Load Failed': emptyProps(),
    'Retry Requested': emptyProps(),
  },
});
