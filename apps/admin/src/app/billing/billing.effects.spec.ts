import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import { provideMockStore } from '@ngrx/store/testing';
import type { Action } from '@ngrx/store';
import type { BillingOverview, Invoice, PlanChangeResult, PlanQuote } from '@omniboard/contracts';
import { Subject } from 'rxjs';
import { API_ORIGIN } from '../auth/api-origin.token';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import { BillingActions } from './billing.actions';
import { BillingEffects, QUOTE_DEBOUNCE_MS } from './billing.effects';
import { INVOICES_PAGE_SIZE, initialBillingState, type BillingState } from './billing.feature';

const API = 'https://api.omniboard.devstand24.ru';
const ORGANIZATION_ID = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';
const BILLING_URL = `${API}/organizations/${ORGANIZATION_ID}/billing`;
const PERIOD = { start: '2026-11-01T00:00:00.000Z', end: '2026-12-01T00:00:00.000Z' };

const freeOverview: BillingOverview = {
  isDemo: true,
  plan: 'free',
  seats: 5,
  period: PERIOD,
  usage: { members: 3, pendingInvitations: 1, boards: 2 },
  limits: { boards: 3, seats: 5 },
  catalog: [],
};
const quote: PlanQuote = {
  isDemo: true,
  plan: 'team',
  seats: 10,
  periodStart: PERIOD.start,
  periodEnd: PERIOD.end,
  creditKopecks: 0,
  newPlanCostKopecks: 690_000,
  amountKopecks: 690_000,
};
const invoice: Invoice = {
  id: '11111111-1111-4111-8111-111111111111',
  number: 'DEMO-000001',
  plan: 'team',
  seats: 10,
  amountKopecks: 690_000,
  periodStart: PERIOD.start,
  periodEnd: PERIOD.end,
  status: 'paid_demo',
  issuedAt: '2026-11-16T00:00:00.000Z',
};
const changeResult: PlanChangeResult = {
  billing: { ...freeOverview, plan: 'team', seats: 10, limits: { boards: 20, seats: 10 } },
  invoice,
};
const downgradeBlockedBody = {
  error: {
    code: 'PLAN_DOWNGRADE_BLOCKED',
    message: 'internal text',
    details: {
      plan: 'free',
      violations: [
        { resource: 'seats', limit: 5, used: 9 },
        { resource: 'boards', limit: 3, used: 7 },
      ],
    },
  },
};

describe('BillingEffects', () => {
  let actions$: Subject<Action>;
  let effects: BillingEffects;
  let http: HttpTestingController;

  function setup(state: Partial<BillingState> = { overview: freeOverview }): void {
    actions$ = new Subject<Action>();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideMockActions(() => actions$),
        provideMockStore({ initialState: { billing: { ...initialBillingState, ...state } } }),
        { provide: API_ORIGIN, useValue: API },
        BillingEffects,
      ],
    });
    TestBed.inject(CurrentOrganization).select(ORGANIZATION_ID);
    effects = TestBed.inject(BillingEffects);
    http = TestBed.inject(HttpTestingController);
  }

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });

  describe('чтение', () => {
    beforeEach(() => {
      setup();
    });

    it('loadOverview$: GET обзора и разбор по схеме контракта', () => {
      const results: Action[] = [];
      effects.loadOverview$.subscribe((action) => results.push(action));

      actions$.next(BillingActions.opened());
      const request = http.expectOne(BILLING_URL);
      expect(request.request.method).toBe('GET');
      request.flush(freeOverview);

      expect(results).toEqual([BillingActions.overviewLoaded({ overview: freeOverview })]);
    });

    it('loadOverview$: ответ не по контракту (isDemo: false) — сообщение, а не тариф', () => {
      const results: Action[] = [];
      effects.loadOverview$.subscribe((action) => results.push(action));

      actions$.next(BillingActions.opened());
      http.expectOne(BILLING_URL).flush({ ...freeOverview, isDemo: false });

      expect(results).toEqual([
        BillingActions.overviewLoadFailed({
          message: 'Не удалось выполнить действие. Повторите попытку',
        }),
      ]);
    });

    it('loadOverview$: 403 — «Недостаточно прав»', () => {
      const results: Action[] = [];
      effects.loadOverview$.subscribe((action) => results.push(action));

      actions$.next(BillingActions.opened());
      http
        .expectOne(BILLING_URL)

        .flush({}, { status: 403, statusText: 'Forbidden' });

      expect(results).toEqual([
        BillingActions.overviewLoadFailed({ message: 'Недостаточно прав для этого действия' }),
      ]);
    });

    it('openInvoices$: открытие и успешная смена тарифа просят первую страницу счетов', () => {
      const results: Action[] = [];
      effects.openInvoices$.subscribe((action) => results.push(action));

      actions$.next(BillingActions.opened());
      actions$.next(BillingActions.planChangeSucceeded({ result: changeResult }));

      expect(results).toEqual([
        BillingActions.invoicesPageRequested({ page: 1 }),
        BillingActions.invoicesPageRequested({ page: 1 }),
      ]);
    });

    it('loadInvoices$: страница и размер уходят в query, ответ разбирается', () => {
      const results: Action[] = [];
      effects.loadInvoices$.subscribe((action) => results.push(action));
      const page = { items: [invoice], total: 26, page: 2, limit: 25 };

      actions$.next(BillingActions.invoicesPageRequested({ page: 2 }));
      const request = http.expectOne(
        `${BILLING_URL}/invoices?page=2&limit=${String(INVOICES_PAGE_SIZE)}`,
      );
      request.flush(page);

      expect(results).toEqual([BillingActions.invoicesLoaded({ page })]);
    });

    it('loadInvoices$: новая страница отменяет прежний запрос', () => {
      const results: Action[] = [];
      effects.loadInvoices$.subscribe((action) => results.push(action));

      actions$.next(BillingActions.invoicesPageRequested({ page: 2 }));
      const first = http.expectOne((candidate) => candidate.params.get('page') === '2');
      actions$.next(BillingActions.invoicesPageRequested({ page: 3 }));
      http
        .expectOne((candidate) => candidate.params.get('page') === '3')
        .flush({ items: [], total: 0, page: 3, limit: 25 });

      expect(first.cancelled).toBe(true);
      expect(results).toHaveLength(1);
    });

    it('loadInvoices$: 500 — сообщение о недоступности сервера', () => {
      const results: Action[] = [];
      effects.loadInvoices$.subscribe((action) => results.push(action));

      actions$.next(BillingActions.invoicesPageRequested({ page: 1 }));
      http
        .expectOne((candidate) => candidate.url === `${BILLING_URL}/invoices`)
        .flush({}, { status: 500, statusText: 'Error' });

      expect(results).toEqual([
        BillingActions.invoicesLoadFailed({
          message: 'Сервер недоступен. Повторите попытку позже',
        }),
      ]);
    });
  });

  describe('расчёт с паузой', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      setup();
    });

    it('быстрые изменения дают один запрос с последним выбором', async () => {
      const results: Action[] = [];
      effects.quote$.subscribe((action) => results.push(action));

      for (const seats of [6, 7, 8]) {
        actions$.next(BillingActions.selectionChanged({ selection: { plan: 'team', seats } }));
        await vi.advanceTimersByTimeAsync(QUOTE_DEBOUNCE_MS - 100);
      }
      http.expectNone(`${BILLING_URL}/quote?plan=team&seats=6`);
      await vi.advanceTimersByTimeAsync(100);

      const request = http.expectOne((candidate) => candidate.url === `${BILLING_URL}/quote`);
      expect(request.request.params.get('plan')).toBe('team');
      expect(request.request.params.get('seats')).toBe('8');
      request.flush({ ...quote, seats: 8 });

      expect(results).toEqual([BillingActions.quoteLoaded({ quote: { ...quote, seats: 8 } })]);
    });

    it('выбор «как сейчас» запроса не делает', async () => {
      const results: Action[] = [];
      effects.quote$.subscribe((action) => results.push(action));

      actions$.next(BillingActions.selectionChanged({ selection: { plan: 'free', seats: 5 } }));
      await vi.advanceTimersByTimeAsync(QUOTE_DEBOUNCE_MS);

      http.expectNone((candidate) => candidate.url === `${BILLING_URL}/quote`);
      expect(results).toEqual([]);
    });

    it('возврат к текущему тарифу отменяет расчёт, который уже в пути', async () => {
      const results: Action[] = [];
      effects.quote$.subscribe((action) => results.push(action));

      actions$.next(BillingActions.selectionChanged({ selection: { plan: 'team', seats: 10 } }));
      await vi.advanceTimersByTimeAsync(QUOTE_DEBOUNCE_MS);
      const inFlight = http.expectOne((candidate) => candidate.url === `${BILLING_URL}/quote`);
      actions$.next(BillingActions.selectionChanged({ selection: { plan: 'free', seats: 5 } }));
      await vi.advanceTimersByTimeAsync(QUOTE_DEBOUNCE_MS);

      expect(inFlight.cancelled).toBe(true);
      expect(results).toEqual([]);
    });

    it('409 PLAN_DOWNGRADE_BLOCKED при расчёте несёт перечень нарушений', async () => {
      const results: Action[] = [];
      effects.quote$.subscribe((action) => results.push(action));

      actions$.next(BillingActions.selectionChanged({ selection: { plan: 'team', seats: 10 } }));
      await vi.advanceTimersByTimeAsync(QUOTE_DEBOUNCE_MS);
      http
        .expectOne((candidate) => candidate.url === `${BILLING_URL}/quote`)
        .flush(downgradeBlockedBody, { status: 409, statusText: 'Conflict' });

      expect(results).toHaveLength(1);
      expect(results[0]).toMatchObject({
        type: BillingActions.quoteFailed.type,
        failure: {
          violations: [
            { resource: 'seats', limit: 5, used: 9 },
            { resource: 'boards', limit: 3, used: 7 },
          ],
        },
      });
    });
  });

  describe('смена тарифа', () => {
    beforeEach(() => {
      setup();
    });

    const selection = { plan: 'team', seats: 10 } as const;

    it('POST plan-change с тарифом и числом мест, без каких-либо платёжных данных', () => {
      const results: Action[] = [];
      effects.changePlan$.subscribe((action) => results.push(action));

      actions$.next(BillingActions.planChangeRequested({ selection }));
      const request = http.expectOne(`${BILLING_URL}/plan-change`);
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({ plan: 'team', seats: 10 });
      request.flush(changeResult, { status: 201, statusText: 'Created' });

      expect(results).toEqual([BillingActions.planChangeSucceeded({ result: changeResult })]);
    });

    it('409 PLAN_DOWNGRADE_BLOCKED: сообщение по-русски и нарушения из details', () => {
      const results: Action[] = [];
      effects.changePlan$.subscribe((action) => results.push(action));

      actions$.next(BillingActions.planChangeRequested({ selection: { plan: 'team', seats: 5 } }));
      http
        .expectOne(`${BILLING_URL}/plan-change`)
        .flush(downgradeBlockedBody, { status: 409, statusText: 'Conflict' });

      expect(results).toEqual([
        BillingActions.planChangeFailed({
          failure: {
            message:
              'Нельзя перейти на этот тариф: в организации больше, чем он вмещает. Освободите лишнее и повторите',
            violations: [
              { resource: 'seats', limit: 5, used: 9 },
              { resource: 'boards', limit: 3, used: 7 },
            ],
          },
        }),
      ]);
    });

    it('409 без details: сообщение есть, перечень пуст', () => {
      const results: Action[] = [];
      effects.changePlan$.subscribe((action) => results.push(action));

      actions$.next(BillingActions.planChangeRequested({ selection }));
      http
        .expectOne(`${BILLING_URL}/plan-change`)
        .flush(
          { error: { code: 'PLAN_DOWNGRADE_BLOCKED', message: 'x' } },
          { status: 409, statusText: 'Conflict' },
        );

      expect(results[0]).toMatchObject({ failure: { violations: [] } });
    });

    it('другая ошибка проходит через общий перевод (403)', () => {
      const results: Action[] = [];
      effects.changePlan$.subscribe((action) => results.push(action));

      actions$.next(BillingActions.planChangeRequested({ selection }));
      http
        .expectOne(`${BILLING_URL}/plan-change`)
        .flush({}, { status: 403, statusText: 'Forbidden' });

      expect(results).toEqual([
        BillingActions.planChangeFailed({
          failure: { message: 'Недостаточно прав для этого действия', violations: [] },
        }),
      ]);
    });

    it('повторное подтверждение, пока запрос в пути, игнорируется: второго счёта не будет', () => {
      effects.changePlan$.subscribe();

      actions$.next(BillingActions.planChangeRequested({ selection }));
      actions$.next(BillingActions.planChangeRequested({ selection }));

      http
        .expectOne(`${BILLING_URL}/plan-change`)
        .flush(changeResult, { status: 201, statusText: 'Created' });
    });
  });
});
