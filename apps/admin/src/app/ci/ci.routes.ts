import type { Routes } from '@angular/router';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';
import { CiEffects } from './ci.effects';
import { ciFeature } from './ci.feature';

export const CI_ROUTES: Routes = [
  {
    path: '',
    title: 'CI/CD',
    loadComponent: () => import('./ci-page.component').then((module) => module.CiPageComponent),
    providers: [provideState(ciFeature), provideEffects(CiEffects)],
  },
];
