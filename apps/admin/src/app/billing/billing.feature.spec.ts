import type { BillingOverview, Invoice, PlanChangeResult, PlanQuote } from '@omniboard/contracts';
import { BillingActions } from './billing.actions';
import {
  billingFeature,
  initialBillingState,
  isCurrentSelection,
  type BillingState,
} from './billing.feature';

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
const teamOverview: BillingOverview = {
  ...freeOverview,
  plan: 'team',
  seats: 10,
  limits: { boards: 20, seats: 10 },
};
const quoteOf = (overrides: Partial<PlanQuote> = {}): PlanQuote => ({
  isDemo: true,
  plan: 'team',
  seats: 10,
  periodStart: PERIOD.start,
  periodEnd: PERIOD.end,
  creditKopecks: 0,
  newPlanCostKopecks: 690_000,
  amountKopecks: 690_000,
  ...overrides,
});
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
const result: PlanChangeResult = { billing: teamOverview, invoice };

const reduce = billingFeature.reducer;
const loaded: BillingState = reduce(
  initialBillingState,
  BillingActions.overviewLoaded({ overview: freeOverview }),
);
const selected: BillingState = reduce(
  loaded,
  BillingActions.selectionChanged({ selection: { plan: 'team', seats: 10 } }),
);
const failure = {
  message: 'Нельзя',
  violations: [{ resource: 'seats' as const, limit: 5, used: 9 }],
};

describe('billingFeature: загрузка', () => {
  it('opened включает загрузку обзора и счетов и сбрасывает ошибку обзора', () => {
    const state = reduce(
      { ...initialBillingState, overviewError: 'старая' },
      BillingActions.opened(),
    );

    expect(state.overviewStatus).toBe('loading');
    expect(state.invoicesStatus).toBe('loading');
    expect(state.overviewError).toBeNull();
  });

  it('сбой обзора не стирает уже показанный тариф', () => {
    const state = reduce(
      loaded,
      BillingActions.overviewLoadFailed({ message: 'Сервер недоступен' }),
    );

    expect(state.overview).toEqual(freeOverview);
    expect(state.overviewStatus).toBe('failed');
    expect(state.overviewError).toBe('Сервер недоступен');
  });

  it('страница счетов заменяет список и запоминает номер страницы', () => {
    const state = reduce(
      initialBillingState,
      BillingActions.invoicesLoaded({ page: { items: [invoice], total: 31, page: 2, limit: 25 } }),
    );

    expect(state).toMatchObject({ invoices: [invoice], invoicesTotal: 31, invoicesPage: 2 });
    expect(state.invoicesStatus).toBe('loaded');
  });

  it('запрос страницы счетов и её сбой', () => {
    const requested = reduce(loaded, BillingActions.invoicesPageRequested({ page: 3 }));
    const failed = reduce(requested, BillingActions.invoicesLoadFailed({ message: 'Ошибка' }));

    expect(requested).toMatchObject({ invoicesPage: 3, invoicesStatus: 'loading' });
    expect(failed).toMatchObject({ invoicesStatus: 'failed', invoicesError: 'Ошибка' });
  });
});

describe('billingFeature: выбор тарифа и расчёт', () => {
  it('другой тариф ставит расчёт в ожидание', () => {
    expect(selected.selection).toEqual({ plan: 'team', seats: 10 });
    expect(selected.quoteStatus).toBe('loading');
    expect(selected.quote).toBeNull();
  });

  it('выбор «как сейчас» расчёта не ждёт', () => {
    const state = reduce(
      loaded,
      BillingActions.selectionChanged({ selection: { plan: 'free', seats: 5 } }),
    );

    expect(state.quoteStatus).toBe('idle');
    expect(isCurrentSelection(state.overview, state.selection)).toBe(true);
  });

  it('новый выбор сбрасывает прежний расчёт и ошибку смены', () => {
    const withQuote = reduce(selected, BillingActions.quoteLoaded({ quote: quoteOf() }));
    const failed = reduce(withQuote, BillingActions.planChangeFailed({ failure }));
    const next = reduce(
      failed,
      BillingActions.selectionChanged({ selection: { plan: 'team', seats: 11 } }),
    );

    expect(next.quote).toBeNull();
    expect(next.changeFailure).toBeNull();
  });

  it('расчёт под текущий выбор сохраняется', () => {
    const state = reduce(selected, BillingActions.quoteLoaded({ quote: quoteOf() }));

    expect(state.quote).toEqual(quoteOf());
    expect(state.quoteStatus).toBe('loaded');
  });

  it('запоздавший расчёт для прежнего выбора отбрасывается', () => {
    const state = reduce(selected, BillingActions.quoteLoaded({ quote: quoteOf({ seats: 7 }) }));

    expect(state.quote).toBeNull();
    expect(state.quoteStatus).toBe('loading');
  });

  it('ошибка расчёта хранит причину и убирает сумму', () => {
    const state = reduce(selected, BillingActions.quoteFailed({ failure }));

    expect(state.quoteFailure).toEqual(failure);
    expect(state.quoteStatus).toBe('failed');
  });

  it('selectionCleared снимает выбор, расчёт и ошибки', () => {
    const state = reduce(
      reduce(selected, BillingActions.quoteFailed({ failure })),
      BillingActions.selectionCleared(),
    );

    expect(state).toMatchObject({ selection: null, quote: null, quoteFailure: null });
    expect(state.quoteStatus).toBe('idle');
  });
});

describe('billingFeature: смена тарифа', () => {
  const quoted = reduce(selected, BillingActions.quoteLoaded({ quote: quoteOf() }));

  it('запрос смены блокирует повтор и убирает прежнюю ошибку', () => {
    const state = reduce(
      reduce(quoted, BillingActions.planChangeFailed({ failure })),
      BillingActions.planChangeRequested({ selection: { plan: 'team', seats: 10 } }),
    );

    expect(state.changeStatus).toBe('saving');
    expect(state.changeFailure).toBeNull();
  });

  it('успех подменяет обзор ответом сервера и снимает выбор с расчётом', () => {
    const state = reduce(quoted, BillingActions.planChangeSucceeded({ result }));

    expect(state.overview).toEqual(teamOverview);
    expect(state).toMatchObject({ selection: null, quote: null, changeStatus: 'idle' });
  });

  it('отказ сохраняет выбор и расчёт, чтобы можно было поправить число мест', () => {
    const state = reduce(quoted, BillingActions.planChangeFailed({ failure }));

    expect(state.changeFailure).toEqual(failure);
    expect(state.changeStatus).toBe('idle');
    expect(state.selection).toEqual({ plan: 'team', seats: 10 });
    expect(state.overview).toEqual(freeOverview);
  });

  it('ошибку можно закрыть', () => {
    const state = reduce(
      reduce(quoted, BillingActions.planChangeFailed({ failure })),
      BillingActions.planChangeErrorDismissed(),
    );

    expect(state.changeFailure).toBeNull();
  });
});

describe('billingFeature: селекторы', () => {
  const select = <T>(selector: (state: { billing: BillingState }) => T, billing: BillingState): T =>
    selector({ billing });

  it('места: занято = участники + приглашения, куплено и лимит из обзора', () => {
    expect(select(billingFeature.selectSeats, loaded)).toEqual({ used: 4, purchased: 5, limit: 5 });
    expect(select(billingFeature.selectSeats, initialBillingState)).toBeNull();
  });

  it('подтвердить нельзя без расчёта под выбор и во время сохранения', () => {
    const quoted = reduce(selected, BillingActions.quoteLoaded({ quote: quoteOf() }));
    const saving = reduce(
      quoted,
      BillingActions.planChangeRequested({ selection: { plan: 'team', seats: 10 } }),
    );

    expect(select(billingFeature.selectCanConfirm, selected)).toBe(false);
    expect(select(billingFeature.selectCanConfirm, quoted)).toBe(true);
    expect(select(billingFeature.selectCanConfirm, saving)).toBe(false);
  });

  it('выбор «как сейчас» не считается сменой тарифа', () => {
    const same = reduce(
      loaded,
      BillingActions.selectionChanged({ selection: { plan: 'free', seats: 5 } }),
    );

    expect(select(billingFeature.selectIsSelectionChange, same)).toBe(false);
    expect(select(billingFeature.selectIsSelectionChange, selected)).toBe(true);
  });
});
