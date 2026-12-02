import type { Routes } from '@angular/router';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';
import { BillingEffects } from './billing.effects';
import { billingFeature } from './billing.feature';

export const BILLING_ROUTES: Routes = [
  {
    path: '',
    title: 'Биллинг (демо)',
    loadComponent: () =>
      import('./billing-page.component').then((module) => module.BillingPageComponent),
    providers: [provideState(billingFeature), provideEffects(BillingEffects)],
  },
];
