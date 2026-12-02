import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormControl,
  ReactiveFormsModule,
  Validators,
  type ValidationErrors,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, type PageEvent } from '@angular/material/paginator';
import { MatTableModule } from '@angular/material/table';
import { Store } from '@ngrx/store';
import type { BillingPlan, Invoice, PlanOffer } from '@omniboard/contracts';
import { formatRubles } from './format-rubles';
import { BillingActions } from './billing.actions';
import { billingFeature, INVOICES_PAGE_SIZE } from './billing.feature';
import { PaymentMethodFormComponent } from './payment-method-form.component';

export const BILLING_DEMO_NOTICE = 'Демо: оплата не подключена, деньги не списываются';

// eslint-disable-next-line @typescript-eslint/unbound-method
const required = Validators.required;

const MIN_SEATS = 1;
const INVOICE_STATUS_LABELS = { paid_demo: 'Оплачен (демо)' } as const;
const RESOURCE_LABELS = { seats: 'Места', boards: 'Доски' } as const;

function numberOf(value: unknown): number | null {
  return typeof value === 'number' ? value : null;
}

@Component({
  selector: 'app-billing-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatPaginatorModule,
    MatTableModule,
    PaymentMethodFormComponent,
  ],
  templateUrl: './billing-page.component.html',
  styleUrl: './billing-page.component.scss',
})
export class BillingPageComponent {
  private readonly store = inject(Store);

  protected readonly overview = this.store.selectSignal(billingFeature.selectOverview);
  protected readonly overviewStatus = this.store.selectSignal(billingFeature.selectOverviewStatus);
  protected readonly overviewError = this.store.selectSignal(billingFeature.selectOverviewError);
  protected readonly seats = this.store.selectSignal(billingFeature.selectSeats);
  protected readonly selection = this.store.selectSignal(billingFeature.selectSelection);
  protected readonly isSelectionChange = this.store.selectSignal(
    billingFeature.selectIsSelectionChange,
  );
  protected readonly quote = this.store.selectSignal(billingFeature.selectQuote);
  protected readonly quoteStatus = this.store.selectSignal(billingFeature.selectQuoteStatus);
  protected readonly quoteFailure = this.store.selectSignal(billingFeature.selectQuoteFailure);
  protected readonly canConfirm = this.store.selectSignal(billingFeature.selectCanConfirm);
  protected readonly changeStatus = this.store.selectSignal(billingFeature.selectChangeStatus);
  protected readonly changeFailure = this.store.selectSignal(billingFeature.selectChangeFailure);
  protected readonly invoices = this.store.selectSignal(billingFeature.selectInvoices);
  protected readonly invoicesTotal = this.store.selectSignal(billingFeature.selectInvoicesTotal);
  protected readonly invoicesPage = this.store.selectSignal(billingFeature.selectInvoicesPage);
  protected readonly invoicesStatus = this.store.selectSignal(billingFeature.selectInvoicesStatus);
  protected readonly invoicesError = this.store.selectSignal(billingFeature.selectInvoicesError);

  protected readonly demoNotice = BILLING_DEMO_NOTICE;
  protected readonly invoiceColumns = ['number', 'plan', 'seats', 'period', 'amount', 'status'];
  protected readonly invoicesPageSize = INVOICES_PAGE_SIZE;
  protected readonly resourceLabels = RESOURCE_LABELS;
  protected readonly formatRubles = formatRubles;

  protected readonly isConfirming = signal(false);

  /** The selected plan, or the current one if nothing is selected. */
  protected readonly chosenPlan = computed(
    () => this.selection()?.plan ?? this.overview()?.plan ?? null,
  );
  protected readonly offers = computed(() => this.overview()?.catalog ?? []);
  private readonly chosenOffer = computed(
    () => this.offers().find((offer) => offer.plan === this.chosenPlan()) ?? null,
  );
  protected readonly currentOffer = computed(
    () => this.offers().find((offer) => offer.plan === this.overview()?.plan) ?? null,
  );
  protected readonly isSeatsEditable = computed(() => this.chosenPlan() !== 'free');
  protected readonly isConfirmOpen = computed(() => this.isConfirming() && this.canConfirm());

  protected readonly seatsControl = new FormControl<number | null>(MIN_SEATS, {
    validators: [
      required,
      Validators.min(MIN_SEATS),
      (control): ValidationErrors | null => this.seatsOverPlanMax(numberOf(control.value)),
      (control): ValidationErrors | null => {
        const value = numberOf(control.value);
        return value !== null && !Number.isInteger(value) ? { seatsInteger: true } : null;
      },
    ],
  });

  constructor() {
    this.store.dispatch(BillingActions.opened());

    effect(() => {
      const overview = this.overview();
      if (overview !== null && this.selection() === null) {
        this.seatsControl.setValue(overview.seats, { emitEvent: false });
      }
    });

    this.seatsControl.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.isConfirming.set(false);
      this.dispatchSelection(this.chosenPlan());
    });
  }

  protected chooseOffer(offer: PlanOffer): void {
    this.isConfirming.set(false);
    const seats =
      offer.plan === 'free'
        ? offer.maxSeats
        : Math.min(this.seatsControl.value ?? MIN_SEATS, offer.maxSeats);
    this.seatsControl.setValue(seats, { emitEvent: false });
    this.seatsControl.updateValueAndValidity({ emitEvent: false });
    this.dispatchSelection(offer.plan);
  }

  protected openConfirm(): void {
    this.isConfirming.set(true);
  }

  protected cancelConfirm(): void {
    this.isConfirming.set(false);
  }

  protected resetSelection(): void {
    this.isConfirming.set(false);
    this.store.dispatch(BillingActions.selectionCleared());
    const overview = this.overview();
    if (overview !== null) this.seatsControl.setValue(overview.seats, { emitEvent: false });
  }

  protected confirm(): void {
    const selection = this.selection();
    if (selection === null || !this.canConfirm()) return;
    this.store.dispatch(BillingActions.planChangeRequested({ selection }));
  }

  protected dismissChangeFailure(): void {
    this.store.dispatch(BillingActions.planChangeErrorDismissed());
  }

  protected onInvoicesPage(event: PageEvent): void {
    this.store.dispatch(BillingActions.invoicesPageRequested({ page: event.pageIndex + 1 }));
  }

  protected invoiceStatusLabel(status: Invoice['status']): string {
    return INVOICE_STATUS_LABELS[status];
  }

  protected planName(plan: BillingPlan): string {
    return this.offers().find((offer) => offer.plan === plan)?.name ?? plan;
  }

  private dispatchSelection(plan: BillingPlan | null): void {
    const seats = this.seatsControl.value;
    if (plan === null || seats === null || this.seatsControl.invalid) return;
    this.store.dispatch(BillingActions.selectionChanged({ selection: { plan, seats } }));
  }

  private seatsOverPlanMax(value: number | null): ValidationErrors | null {
    const max = this.chosenOffer()?.maxSeats;
    if (value === null || max === undefined || value <= max) return null;
    return { seatsMax: { max } };
  }
}
