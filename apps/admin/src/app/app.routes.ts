import type { Routes } from '@angular/router';
import { DEFAULT_SECTION_PATH } from './sections/admin-sections';
import { NotFoundComponent } from './sections/not-found.component';

const TITLE_SUFFIX = 'OmniBoard — администрирование';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: DEFAULT_SECTION_PATH },
  {
    path: '',
    loadChildren: () => import('./access/access.routes').then((module) => module.ACCESS_ROUTES),
  },
  {
    path: 'projects',
    loadChildren: () =>
      import('./projects/projects.routes').then((module) => module.PROJECTS_ROUTES),
  },
  {
    path: 'billing',
    loadChildren: () => import('./billing/billing.routes').then((module) => module.BILLING_ROUTES),
  },
  {
    path: 'analytics',
    loadChildren: () =>
      import('./analytics/analytics.routes').then((module) => module.ANALYTICS_ROUTES),
  },
  {
    path: 'cicd',
    loadChildren: () => import('./ci/ci.routes').then((module) => module.CI_ROUTES),
  },
  { path: '**', title: `Страница не найдена — ${TITLE_SUFFIX}`, component: NotFoundComponent },
];
