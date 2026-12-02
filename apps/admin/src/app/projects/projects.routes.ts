import type { Routes } from '@angular/router';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';
import { ProjectsEffects } from './projects.effects';
import { projectsFeature } from './projects.feature';

export const PROJECTS_ROUTES: Routes = [
  {
    path: '',
    title: 'Проекты',
    loadComponent: () =>
      import('./projects-page.component').then((module) => module.ProjectsPageComponent),
    providers: [provideState(projectsFeature), provideEffects(ProjectsEffects)],
  },
];
