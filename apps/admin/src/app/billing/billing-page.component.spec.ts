import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideEffects } from '@ngrx/effects';
import { provideState, provideStore } from '@ngrx/store';
import type { BillingOverview, Invoice } from '@omniboard/contracts';
import { API_ORIGIN } from '../auth/api-origin.token';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import { FORM_FIELD_DEFAULTS_PROVIDER } from '../core/form-field-defaults';
import { BILLING_DEMO_NOTICE, BillingPageComponent } from './billing-page.component';
import { BillingEffects, QUOTE_DEBOUNCE_MS } from './billing.effects';
import { billingFeature } from './billing.feature';

const API = 'https://api.omniboard.devstand24.ru';
const ORGANIZATION_ID = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';
const BILLING_URL = `${API}/organizations/${ORGANIZATION_ID}/billing`;
const PERIOD = { start: '2026-11-01T00:00:00.000Z', end: '2026-12-01T00:00:00.000Z' };

const overview: BillingOverview = {
  isDemo: true,
  plan: 'free',
  seats: 5,
  period: PERIOD,
  usage: { members: 3, pendingInvitations: 1, boards: 2 },
  limits: { boards: 3, seats: 5 },
  catalog: [
    { plan: 'free', name: 'Free', seatPriceKopecks: 0, maxBoards: 3, maxSeats: 5 },
    { plan: 'team', name: 'Team', seatPriceKopecks: 69_000, maxBoards: 20, maxSeats: 50 },
    {
      plan: 'business',
      name: 'Business',
      seatPriceKopecks: 129_000,
      maxBoards: null,
      maxSeats: 500,
    },
  ],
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
const quote = {
  isDemo: true,
  plan: 'team',
  seats: 5,
  periodStart: PERIOD.start,
  periodEnd: PERIOD.end,
  creditKopecks: 0,
  newPlanCostKopecks: 345_000,
  amountKopecks: 345_000,
};
const downgradeBlockedBody = {
  error: {
    code: 'PLAN_DOWNGRADE_BLOCKED',
    message: 'internal text',
    details: {
      plan: 'team',
      violations: [
        { resource: 'seats', limit: 5, used: 9 },
        { resource: 'boards', limit: 3, used: 7 },
      ],
    },
  },
};

const expectVisiblePlaceholder = (
  control: HTMLInputElement,
  placeholder: string,
  label: string,
): void => {
  const field = control.closest('mat-form-field');
  expect(control.placeholder).toBe(placeholder);
  expect(field?.classList.contains('mat-form-field-hide-placeholder')).toBe(false);
  expect(field?.querySelector('mat-label')?.textContent.trim()).toBe(label);
};

describe('BillingPageComponent', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<BillingPageComponent>;
  let element: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      imports: [BillingPageComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideStore(),
        provideState(billingFeature),
        provideEffects(BillingEffects),
        FORM_FIELD_DEFAULTS_PROVIDER,
        { provide: API_ORIGIN, useValue: API },
      ],
    });
    TestBed.inject(CurrentOrganization).select(ORGANIZATION_ID);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });

  const invoicesRequests = (): TestRequest[] =>
    http.match((request) => request.url === `${BILLING_URL}/invoices`);

  const text = (): string => element.textContent.replace(/\s+/g, ' ');

  function start(invoices: Invoice[] = [invoice], total = invoices.length): void {
    fixture = TestBed.createComponent(BillingPageComponent);
    fixture.detectChanges();
    http.expectOne(BILLING_URL).flush(overview);
    const [list] = invoicesRequests();
    list?.flush({ items: invoices, total, page: 1, limit: 25 });
    fixture.detectChanges();
    element = fixture.nativeElement as HTMLElement;
  }

  function button(label: string): HTMLButtonElement {
    const found = [...element.querySelectorAll<HTMLButtonElement>('button')].find(
      (candidate) => candidate.textContent.trim() === label,
    );
    if (found === undefined) throw new Error(`нет кнопки «${label}»`);
    return found;
  }

  function offer(name: string): HTMLButtonElement {
    const found = [...element.querySelectorAll<HTMLButtonElement>('button.offer')].find(
      (candidate) => candidate.querySelector('.offer-name')?.textContent.trim().startsWith(name),
    );
    if (found === undefined) throw new Error(`нет тарифа ${name}`);
    return found;
  }

  async function chooseTeamAndQuote(): Promise<void> {
    offer('Team').click();
    await vi.advanceTimersByTimeAsync(QUOTE_DEBOUNCE_MS);
    http.expectOne((request) => request.url === `${BILLING_URL}/quote`).flush(quote);
    fixture.detectChanges();
  }

  it('всегда показывает заметную метку «Демо: оплата не подключена, деньги не списываются»', () => {
    start();

    const notice = element.querySelector('.demo-notice');
    expect(notice?.textContent.trim()).toBe(BILLING_DEMO_NOTICE);
    expect(BILLING_DEMO_NOTICE).toBe('Демо: оплата не подключена, деньги не списываются');
  });

  it('показывает метку и до ответа сервера, и при сбое загрузки', () => {
    fixture = TestBed.createComponent(BillingPageComponent);
    fixture.detectChanges();
    element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.demo-notice')).not.toBeNull();

    http.expectOne(BILLING_URL).flush({}, { status: 500, statusText: 'Error' });
    invoicesRequests().forEach((request) => {
      request.flush({}, { status: 500, statusText: 'Error' });
    });
    fixture.detectChanges();

    expect(element.querySelector('.demo-notice')).not.toBeNull();
    expect(text()).toContain('Сервер недоступен');
  });

  it('текущий тариф, места и тарифы каталога', () => {
    start();

    expect(text()).toContain('Free');
    expect(element.querySelectorAll('button.offer')).toHaveLength(3);
    const seats = [...element.querySelectorAll('.seats > div')].map((item) => [
      item.querySelector('dt')?.textContent.trim(),
      item.querySelector('dd')?.textContent.trim(),
    ]);
    expect(seats).toEqual([
      ['Занято', '4'],
      ['Куплено', '5'],
      ['Лимит', '5'],
    ]);
    expect(offer('Free').textContent).toContain('текущий');
  });

  it('shows a placeholder in the seats field', async () => {
    start();
    await chooseTeamAndQuote();

    const seats = element.querySelector<HTMLInputElement>('.seats-field input');
    if (seats === null) throw new Error('нет поля «Число мест»');
    expectVisiblePlaceholder(seats, '10', 'Число мест');
  });

  it('смена тарифа: сумма расчёта показана в рублях, а не в копейках', async () => {
    start();

    await chooseTeamAndQuote();

    expect(text().replace(/\s/g, ' ')).toMatch(/К оплате \(демо\)\s*3 450,00 ₽/);
    expect(text()).not.toContain('345000');
  });

  it('расчёт ждёт паузы: запрос не уходит на каждое нажатие', async () => {
    start();

    offer('Team').click();
    await vi.advanceTimersByTimeAsync(QUOTE_DEBOUNCE_MS - 1);

    http.expectNone((request) => request.url === `${BILLING_URL}/quote`);
    await vi.advanceTimersByTimeAsync(1);
    http.expectOne((request) => request.url === `${BILLING_URL}/quote`).flush(quote);
  });

  it('подтверждение: смена тарифа уходит только после «Подтвердить», деньги не списываются', async () => {
    start();
    await chooseTeamAndQuote();

    button('Сменить тариф').click();
    fixture.detectChanges();
    http.expectNone(`${BILLING_URL}/plan-change`);
    expect(text()).toContain('деньги не списываются');

    button('Подтвердить').click();
    const request = http.expectOne(`${BILLING_URL}/plan-change`);
    expect(request.request.body).toEqual({ plan: 'team', seats: 5 });
    request.flush(
      { billing: { ...overview, plan: 'team', seats: 5 }, invoice },
      { status: 201, statusText: 'Created' },
    );
    invoicesRequests()[0]?.flush({ items: [invoice], total: 1, page: 1, limit: 25 });
    fixture.detectChanges();

    expect(element.querySelector('.offer.is-chosen .offer-name')?.textContent).toContain('Team');
    expect(element.querySelector('.confirm')).toBeNull();
  });

  it('«Отмена» закрывает подтверждение и ничего не отправляет', async () => {
    start();
    await chooseTeamAndQuote();

    button('Сменить тариф').click();
    fixture.detectChanges();
    button('Отмена').click();
    fixture.detectChanges();

    expect(element.querySelector('.confirm')).toBeNull();
    http.expectNone(`${BILLING_URL}/plan-change`);
  });

  it('409 PLAN_DOWNGRADE_BLOCKED: причина и что мешает, без текста исключения', async () => {
    start();
    await chooseTeamAndQuote();
    button('Сменить тариф').click();
    fixture.detectChanges();
    button('Подтвердить').click();

    http
      .expectOne(`${BILLING_URL}/plan-change`)
      .flush(downgradeBlockedBody, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    const alert = element.querySelector('[role="alert"]');
    expect(alert?.textContent.replace(/\s+/g, ' ')).toContain(
      'Нельзя перейти на этот тариф: в организации больше, чем он вмещает',
    );
    expect(text()).toContain('Места: занято 9, тариф вмещает 5');
    expect(text()).toContain('Доски: занято 7, тариф вмещает 3');
    expect(text()).not.toContain('internal text');
  });

  it('409 PLAN_DOWNGRADE_BLOCKED уже на расчёте: показан перечень, подтвердить нельзя', async () => {
    start();
    offer('Team').click();
    await vi.advanceTimersByTimeAsync(QUOTE_DEBOUNCE_MS);
    http
      .expectOne((request) => request.url === `${BILLING_URL}/quote`)
      .flush(downgradeBlockedBody, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(text()).toContain('Места: занято 9, тариф вмещает 5');
    expect(button('Сменить тариф').disabled).toBe(true);
  });

  it('число мест вне границ тарифа не уходит в расчёт', async () => {
    start();
    offer('Team').click();
    await vi.advanceTimersByTimeAsync(QUOTE_DEBOUNCE_MS);
    http.expectOne((request) => request.url === `${BILLING_URL}/quote`).flush(quote);
    fixture.detectChanges();

    const seats = element.querySelector<HTMLInputElement>('input[type="number"]');
    if (seats === null) throw new Error('нет поля мест');
    for (const value of ['51', '0', '2.5']) {
      seats.value = value;
      seats.dispatchEvent(new Event('input'));
    }
    await vi.advanceTimersByTimeAsync(QUOTE_DEBOUNCE_MS);

    http.expectNone((request) => request.url === `${BILLING_URL}/quote`);
  });

  it('история счетов: суммы в рублях, статус, постраничный запрос', () => {
    start([invoice], 60);

    const rows = [...element.querySelectorAll('tr.mat-mdc-row')].map((row) =>
      row.textContent.replace(/\s/g, ' ').replace(/ +/g, ' ').trim(),
    );
    expect(rows[0]).toContain('DEMO-000001');
    expect(rows[0]).toContain('6 900,00 ₽');
    expect(rows[0]).toContain('Оплачен (демо)');

    element.querySelector<HTMLButtonElement>('button.mat-mdc-paginator-navigation-next')?.click();
    const [next] = invoicesRequests();
    expect(next?.request.params.get('page')).toBe('2');
    expect(next?.request.params.get('limit')).toBe('25');
    next?.flush({ items: [], total: 60, page: 2, limit: 25 });
  });

  it('пустая история: «Счетов пока нет»', () => {
    start([]);

    expect(text()).toContain('Счетов пока нет');
  });
});
