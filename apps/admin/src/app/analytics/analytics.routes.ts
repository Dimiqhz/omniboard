import type { Routes } from '@angular/router';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';
import { AnalyticsEffects } from './analytics.effects';
import { analyticsFeature } from './analytics.feature';

export const ANALYTICS_ROUTES: Routes = [
  {
    path: '',
    title: 'Аналитика',
    loadComponent: () =>
      import('./analytics-page.component').then((module) => module.AnalyticsPageComponent),
    providers: [provideState(analyticsFeature), provideEffects(AnalyticsEffects)],
  },
];
