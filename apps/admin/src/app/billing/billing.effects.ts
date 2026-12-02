import { Injectable, inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import {
  catchError,
  debounceTime,
  defer,
  EMPTY,
  exhaustMap,
  map,
  of,
  switchMap,
  withLatestFrom,
} from 'rxjs';
import { describeApiError } from '../core/errors/describe-api-error';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import { BillingApi } from './billing-api.service';
import { describeBillingFailure } from './billing-failure';
import { BillingActions } from './billing.actions';
import { billingFeature, INVOICES_PAGE_SIZE, isCurrentSelection } from './billing.feature';

/** Debounce after the last plan or seat change, so one quote is requested per choice. */
export const QUOTE_DEBOUNCE_MS = 400;

@Injectable()
export class BillingEffects {
  private readonly actions$ = inject(Actions);
  private readonly store = inject(Store);
  private readonly api = inject(BillingApi);
  private readonly organization = inject(CurrentOrganization);

  readonly loadOverview$ = createEffect(() =>
    this.actions$.pipe(
      ofType(BillingActions.opened),
      switchMap(() =>
        defer(() => this.api.overview(this.organization.require())).pipe(
          map((overview) => BillingActions.overviewLoaded({ overview })),
          catchError((error: unknown) =>
            of(BillingActions.overviewLoadFailed({ message: describeApiError(error) })),
          ),
        ),
      ),
    ),
  );

  /** Loads the first invoice page on open and after a successful plan change. */
  readonly openInvoices$ = createEffect(() =>
    this.actions$.pipe(
      ofType(BillingActions.opened, BillingActions.planChangeSucceeded),
      map(() => BillingActions.invoicesPageRequested({ page: 1 })),
    ),
  );

  /**
   * Requesting a new page cancels the previous request, so a stale page never reaches the table.
   */
  readonly loadInvoices$ = createEffect(() =>
    this.actions$.pipe(
      ofType(BillingActions.invoicesPageRequested),
      switchMap(({ page }) =>
        defer(() => this.api.invoices(this.organization.require(), page, INVOICES_PAGE_SIZE)).pipe(
          map((invoicePage) => BillingActions.invoicesLoaded({ page: invoicePage })),
          catchError((error: unknown) =>
            of(BillingActions.invoicesLoadFailed({ message: describeApiError(error) })),
          ),
        ),
      ),
    ),
  );

  /**
   * Requests a debounced plan change quote; selecting the current plan or clearing the selection
   * cancels pending and in-flight requests, so a stale amount is never shown.
   */
  readonly quote$ = createEffect(() =>
    this.actions$.pipe(
      ofType(BillingActions.selectionChanged, BillingActions.selectionCleared),
      debounceTime(QUOTE_DEBOUNCE_MS),
      withLatestFrom(this.store.select(billingFeature.selectOverview)),
      switchMap(([action, overview]) => {
        if (!('selection' in action) || isCurrentSelection(overview, action.selection)) {
          return EMPTY;
        }
        const { plan, seats } = action.selection;
        return defer(() => this.api.quote(this.organization.require(), { plan, seats })).pipe(
          map((quote) => BillingActions.quoteLoaded({ quote })),
          catchError((error: unknown) =>
            of(BillingActions.quoteFailed({ failure: describeBillingFailure(error) })),
          ),
        );
      }),
    ),
  );

  /**
   * Ignores repeated confirmations while a request is in flight, so no second invoice is created.
   */
  readonly changePlan$ = createEffect(() =>
    this.actions$.pipe(
      ofType(BillingActions.planChangeRequested),
      exhaustMap(({ selection }) =>
        defer(() => this.api.changePlan(this.organization.require(), selection)).pipe(
          map((result) => BillingActions.planChangeSucceeded({ result })),
          catchError((error: unknown) =>
            of(BillingActions.planChangeFailed({ failure: describeBillingFailure(error) })),
          ),
        ),
      ),
    ),
  );
}
