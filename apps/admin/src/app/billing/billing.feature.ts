import { createFeature, createReducer, createSelector, on } from '@ngrx/store';
import {
  INVOICE_LIST_DEFAULT_LIMIT,
  type BillingOverview,
  type Invoice,
  type PlanQuote,
} from '@omniboard/contracts';
import type { RequestStatus } from '../core/request-status';
import { BillingActions, type PlanSelection } from './billing.actions';
import type { BillingFailure } from './billing-failure';

export const INVOICES_PAGE_SIZE = INVOICE_LIST_DEFAULT_LIMIT;

export type ChangeStatus = 'idle' | 'saving';

export interface BillingState {
  readonly overview: BillingOverview | null;
  readonly overviewStatus: RequestStatus;
  readonly overviewError: string | null;
  /** Plan and seats the administrator is trying out; `null` if nothing is selected. */
  readonly selection: PlanSelection | null;
  readonly quote: PlanQuote | null;
  readonly quoteStatus: RequestStatus;
  readonly quoteFailure: BillingFailure | null;
  readonly changeStatus: ChangeStatus;
  readonly changeFailure: BillingFailure | null;
  readonly invoices: readonly Invoice[];
  readonly invoicesTotal: number;
  readonly invoicesPage: number;
  readonly invoicesStatus: RequestStatus;
  readonly invoicesError: string | null;
}

export const initialBillingState: BillingState = {
  overview: null,
  overviewStatus: 'idle',
  overviewError: null,
  selection: null,
  quote: null,
  quoteStatus: 'idle',
  quoteFailure: null,
  changeStatus: 'idle',
  changeFailure: null,
  invoices: [],
  invoicesTotal: 0,
  invoicesPage: 1,
  invoicesStatus: 'idle',
  invoicesError: null,
};

/** Whether the selection equals the current plan, in which case no quote is requested. */
export function isCurrentSelection(
  overview: BillingOverview | null,
  selection: PlanSelection | null,
): boolean {
  return (
    overview !== null &&
    selection !== null &&
    overview.plan === selection.plan &&
    overview.seats === selection.seats
  );
}

const withoutQuote = {
  quote: null,
  quoteStatus: 'idle',
  quoteFailure: null,
} as const satisfies Partial<BillingState>;

export const billingFeature = createFeature({
  name: 'billing',
  reducer: createReducer(
    initialBillingState,
    on(BillingActions.opened, (state): BillingState => ({
      ...state,
      overviewStatus: 'loading',
      overviewError: null,
      invoicesStatus: 'loading',
    })),
    on(BillingActions.overviewLoaded, (state, { overview }): BillingState => ({
      ...state,
      overview,
      overviewStatus: 'loaded',
      overviewError: null,
    })),
    on(BillingActions.overviewLoadFailed, (state, { message }): BillingState => ({
      ...state,
      overviewStatus: 'failed',
      overviewError: message,
    })),
    on(BillingActions.selectionChanged, (state, { selection }): BillingState => ({
      ...state,
      ...withoutQuote,
      selection,
      changeFailure: null,
      quoteStatus: isCurrentSelection(state.overview, selection) ? 'idle' : 'loading',
    })),
    on(BillingActions.selectionCleared, (state): BillingState => ({
      ...state,
      ...withoutQuote,
      selection: null,
      changeFailure: null,
    })),
    on(BillingActions.quoteLoaded, (state, { quote }): BillingState => {
      const isStale = state.selection?.plan !== quote.plan || state.selection.seats !== quote.seats;
      return isStale ? state : { ...state, quote, quoteStatus: 'loaded', quoteFailure: null };
    }),
    on(BillingActions.quoteFailed, (state, { failure }): BillingState => ({
      ...state,
      quote: null,
      quoteStatus: 'failed',
      quoteFailure: failure,
    })),
    on(BillingActions.planChangeRequested, (state): BillingState => ({
      ...state,
      changeStatus: 'saving',
      changeFailure: null,
    })),
    on(BillingActions.planChangeSucceeded, (state, { result }): BillingState => ({
      ...state,
      ...withoutQuote,
      overview: result.billing,
      selection: null,
      changeStatus: 'idle',
      changeFailure: null,
    })),
    on(BillingActions.planChangeFailed, (state, { failure }): BillingState => ({
      ...state,
      changeStatus: 'idle',
      changeFailure: failure,
    })),
    on(BillingActions.planChangeErrorDismissed, (state): BillingState => ({
      ...state,
      changeFailure: null,
    })),
    on(BillingActions.invoicesPageRequested, (state, { page }): BillingState => ({
      ...state,
      invoicesPage: page,
      invoicesStatus: 'loading',
      invoicesError: null,
    })),
    on(BillingActions.invoicesLoaded, (state, { page }): BillingState => ({
      ...state,
      invoices: page.items,
      invoicesTotal: page.total,
      invoicesPage: page.page,
      invoicesStatus: 'loaded',
      invoicesError: null,
    })),
    on(BillingActions.invoicesLoadFailed, (state, { message }): BillingState => ({
      ...state,
      invoicesStatus: 'failed',
      invoicesError: message,
    })),
  ),
  extraSelectors: ({ selectOverview, selectSelection, selectQuote, selectChangeStatus }) => ({
    /** Seats used by members and invitations, seats purchased, and the plan's capacity. */
    selectSeats: createSelector(selectOverview, (overview) =>
      overview === null
        ? null
        : {
            used: overview.usage.members + overview.usage.pendingInvitations,
            purchased: overview.seats,
            limit: overview.limits.seats,
          },
    ),
    selectIsSelectionChange: createSelector(
      selectOverview,
      selectSelection,
      (overview, selection) => selection !== null && !isCurrentSelection(overview, selection),
    ),
    /** Only a change that already has a quote can be confirmed. */
    selectCanConfirm: createSelector(
      selectSelection,
      selectQuote,
      selectChangeStatus,
      (selection, quote, changeStatus) =>
        selection !== null &&
        quote !== null &&
        quote.plan === selection.plan &&
        quote.seats === selection.seats &&
        changeStatus === 'idle',
    ),
  }),
});
