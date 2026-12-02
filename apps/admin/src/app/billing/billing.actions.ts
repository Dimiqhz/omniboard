import { createActionGroup, emptyProps, props } from '@ngrx/store';
import type {
  BillingOverview,
  BillingPlan,
  InvoicePage,
  PlanChangeResult,
  PlanQuote,
} from '@omniboard/contracts';
import type { BillingFailure } from './billing-failure';

export interface PlanSelection {
  readonly plan: BillingPlan;
  readonly seats: number;
}

export const BillingActions = createActionGroup({
  source: 'Billing',
  events: {
    Opened: emptyProps(),
    'Overview Loaded': props<{ overview: BillingOverview }>(),
    'Overview Load Failed': props<{ message: string }>(),
    'Selection Changed': props<{ selection: PlanSelection }>(),
    'Selection Cleared': emptyProps(),
    'Quote Loaded': props<{ quote: PlanQuote }>(),
    'Quote Failed': props<{ failure: BillingFailure }>(),
    'Plan Change Requested': props<{ selection: PlanSelection }>(),
    'Plan Change Succeeded': props<{ result: PlanChangeResult }>(),
    'Plan Change Failed': props<{ failure: BillingFailure }>(),
    'Plan Change Error Dismissed': emptyProps(),
    'Invoices Page Requested': props<{ page: number }>(),
    'Invoices Loaded': props<{ page: InvoicePage }>(),
    'Invoices Load Failed': props<{ message: string }>(),
  },
});
