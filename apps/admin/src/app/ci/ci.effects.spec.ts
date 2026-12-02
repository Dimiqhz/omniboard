import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import type { Action } from '@ngrx/store';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import type { CiConnection, PipelinesResponse } from '@omniboard/contracts';
import { Subject, type Observable, type Subscription } from 'rxjs';
import { API_ORIGIN } from '../auth/api-origin.token';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import { CiActions } from './ci.actions';
import { CI_POLL_INTERVAL_MS, CiEffects } from './ci.effects';
import { initialCiState, type CiState } from './ci.feature';

const API = 'https://api.omniboard.devstand24.ru';
const ORGANIZATION_ID = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';
const PROJECT_ID = '5a7e1d93-2c48-4f60-a8b5-3d9c0e7f1624';
const OTHER_PROJECT_ID = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const PROJECTS_URL = `${API}/projects`;
const pipelinesUrl = (projectId: string): string => `${API}/projects/${projectId}/pipelines`;
const connectionUrl = (projectId: string): string => `${API}/projects/${projectId}/ci-connection`;

const connection: CiConnection = {
  id: '7c3d2e41-5f60-4a97-8b18-2e9d0a4c6f35',
  projectId: PROJECT_ID,
  provider: 'github',
  repository: 'devstand24/omniboard',
  createdAt: '2026-12-01T09:00:00.000Z',
};
const response: PipelinesResponse = {
  runs: [],
  source: 'github',
  fetchedAt: '2026-12-01T10:44:00.000Z',
};
const connectedState = (projectId: string = PROJECT_ID): Partial<CiState> => ({
  projectId,
  connection: { ...connection, projectId },
  connectionStatus: 'loaded',
});

describe('CiEffects', () => {
  let actions$: Subject<Action>;
  let effects: CiEffects;
  let http: HttpTestingController;
  let store: MockStore<{ ci: CiState }>;
  let subscriptions: Subscription[];
  let results: Action[];

  function setup(state: Partial<CiState> = connectedState()): void {
    actions$ = new Subject<Action>();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideMockActions(() => actions$),
        provideMockStore({ initialState: { ci: { ...initialCiState, ...state } } }),
        { provide: API_ORIGIN, useValue: API },
        CiEffects,
      ],
    });
    TestBed.inject(CurrentOrganization).select(ORGANIZATION_ID);
    effects = TestBed.inject(CiEffects);
    http = TestBed.inject(HttpTestingController);
    store = TestBed.inject<MockStore<{ ci: CiState }>>(MockStore);
    results = [];
    subscriptions = [];
  }

  function run(effect$: Observable<Action>): void {
    subscriptions.push(effect$.subscribe((action) => results.push(action)));
  }

  function setCi(state: Partial<CiState>): void {
    store.setState({ ci: { ...initialCiState, ...state } });
  }

  const requestsTo = (url: string): TestRequest[] => http.match((request) => request.url === url);
  const tick = (milliseconds: number): void => {
    vi.advanceTimersByTime(milliseconds);
  };

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    subscriptions.forEach((subscription) => {
      subscription.unsubscribe();
    });
    vi.useRealTimers();
    http.verify();
  });

  describe('loadProjects$', () => {
    it('берёт из ответа только проекты текущей организации', () => {
      setup();
      run(effects.loadProjects$);

      actions$.next(CiActions.opened());
      http.expectOne(PROJECTS_URL).flush({
        items: [
          { id: PROJECT_ID, organizationId: ORGANIZATION_ID, key: 'OMNI', name: 'OmniBoard' },
          { id: OTHER_PROJECT_ID, organizationId: 'другая', key: 'XXX', name: 'Чужой' },
        ],
      });

      expect(results).toEqual([
        CiActions.projectsLoaded({
          projects: [{ id: PROJECT_ID, key: 'OMNI', name: 'OmniBoard' }],
        }),
      ]);
    });

    it('ошибка сервера: человекочитаемое сообщение, а не тело ответа', () => {
      setup();
      run(effects.loadProjects$);

      actions$.next(CiActions.opened());
      http
        .expectOne(PROJECTS_URL)
        .flush('stack trace', { status: 500, statusText: 'Server Error' });

      expect(results).toEqual([
        CiActions.projectsLoadFailed({ message: 'Сервер недоступен. Повторите попытку позже' }),
      ]);
    });
  });

  describe('loadConnection$', () => {
    it('после выбора проекта спрашивает подключённый репозиторий', () => {
      setup();
      run(effects.loadConnection$);

      actions$.next(CiActions.projectsLoaded({ projects: [] }));
      requestsTo(connectionUrl(PROJECT_ID))[0]?.flush(connection);

      expect(results).toEqual([CiActions.connectionLoaded({ connection })]);
    });

    it('404 — проект ничему не подключён: это ответ, а не ошибка', () => {
      setup();
      run(effects.loadConnection$);

      actions$.next(CiActions.projectChanged({ projectId: PROJECT_ID }));
      requestsTo(connectionUrl(PROJECT_ID))[0]?.flush(
        { error: { code: 'NOT_FOUND', message: 'x' } },
        { status: 404, statusText: 'Not Found' },
      );

      expect(results).toEqual([CiActions.connectionLoaded({ connection: null })]);
    });

    it('403: остаётся ошибкой с понятным текстом', () => {
      setup();
      run(effects.loadConnection$);

      actions$.next(CiActions.projectChanged({ projectId: PROJECT_ID }));
      requestsTo(connectionUrl(PROJECT_ID))[0]?.flush(null, {
        status: 403,
        statusText: 'Forbidden',
      });

      expect(results).toEqual([
        CiActions.connectionLoadFailed({ message: 'Недостаточно прав для этого действия' }),
      ]);
    });

    it('быстрая смена проекта отменяет запрос предыдущего', () => {
      setup();
      run(effects.loadConnection$);

      actions$.next(CiActions.projectChanged({ projectId: PROJECT_ID }));
      const [first] = requestsTo(connectionUrl(PROJECT_ID));
      setCi(connectedState(OTHER_PROJECT_ID));
      actions$.next(CiActions.projectChanged({ projectId: OTHER_PROJECT_ID }));

      expect(first?.cancelled).toBe(true);
      requestsTo(connectionUrl(OTHER_PROJECT_ID))[0]?.flush({
        ...connection,
        projectId: OTHER_PROJECT_ID,
      });
    });

    it('без выбранного проекта запроса нет', () => {
      setup({ projectId: null });
      run(effects.loadConnection$);

      actions$.next(CiActions.projectsLoaded({ projects: [] }));

      expect(results).toEqual([]);
    });
  });

  describe('connect$', () => {
    const request = { provider: 'gitlab', repository: 'acme/platform/api' } as const;

    it('отправляет PUT только с провайдером и репозиторием — без токена', () => {
      setup();
      run(effects.connect$);

      actions$.next(CiActions.connectRequested({ request }));
      const [put] = requestsTo(connectionUrl(PROJECT_ID));
      expect(put?.request.method).toBe('PUT');
      expect(put?.request.body).toEqual(request);
      put?.flush({ ...connection, ...request });

      expect(results).toEqual([
        CiActions.connectSucceeded({ connection: { ...connection, ...request } }),
      ]);
    });

    it('400: сообщение о проверке данных', () => {
      setup();
      run(effects.connect$);

      actions$.next(CiActions.connectRequested({ request }));
      requestsTo(connectionUrl(PROJECT_ID))[0]?.flush(
        { error: { code: 'VALIDATION_FAILED', message: 'x' } },
        { status: 400, statusText: 'Bad Request' },
      );

      expect(results).toEqual([CiActions.connectFailed({ message: 'Проверьте введённые данные' })]);
    });

    it('повторное нажатие, пока запрос идёт, второго запроса не создаёт', () => {
      setup();
      run(effects.connect$);

      actions$.next(CiActions.connectRequested({ request }));
      actions$.next(CiActions.connectRequested({ request }));

      const puts = requestsTo(connectionUrl(PROJECT_ID));
      expect(puts).toHaveLength(1);
      puts[0]?.flush({ ...connection, ...request });
    });
  });

  describe('pollRuns$', () => {
    it('первый запрос сразу, затем раз в 30 секунд', () => {
      setup();
      run(effects.pollRuns$);
      actions$.next(CiActions.opened());

      expect(requestsTo(pipelinesUrl(PROJECT_ID))).toHaveLength(0);
      tick(0);
      requestsTo(pipelinesUrl(PROJECT_ID)).forEach((req) => {
        req.flush(response);
      });

      tick(CI_POLL_INTERVAL_MS - 1);
      expect(requestsTo(pipelinesUrl(PROJECT_ID))).toHaveLength(0);
      tick(1);
      const second = requestsTo(pipelinesUrl(PROJECT_ID));
      expect(second).toHaveLength(1);
      second[0]?.flush(response);
      tick(CI_POLL_INTERVAL_MS);
      requestsTo(pipelinesUrl(PROJECT_ID)).forEach((req) => {
        req.flush(response);
      });

      expect(results).toEqual([
        CiActions.runsLoaded({ response }),
        CiActions.runsLoaded({ response }),
        CiActions.runsLoaded({ response }),
      ]);
    });

    it('интервал — тридцать секунд', () => {
      expect(CI_POLL_INTERVAL_MS).toBe(30_000);
    });

    it('уход со страницы останавливает таймер и отменяет запрос в пути', () => {
      setup();
      run(effects.pollRuns$);
      actions$.next(CiActions.opened());
      tick(0);
      const [inFlight] = requestsTo(pipelinesUrl(PROJECT_ID));

      actions$.next(CiActions.closed());

      expect(inFlight?.cancelled).toBe(true);
      tick(CI_POLL_INTERVAL_MS * 4);
      expect(requestsTo(pipelinesUrl(PROJECT_ID))).toHaveLength(0);
      expect(results).toEqual([]);
    });

    it('страницу открыли снова — опрос возобновляется', () => {
      setup();
      run(effects.pollRuns$);
      actions$.next(CiActions.opened());
      tick(0);
      requestsTo(pipelinesUrl(PROJECT_ID)).forEach((req) => {
        req.flush(response);
      });
      actions$.next(CiActions.closed());

      actions$.next(CiActions.opened());
      tick(0);

      const again = requestsTo(pipelinesUrl(PROJECT_ID));
      expect(again).toHaveLength(1);
      again[0]?.flush(response);
    });

    it('ошибка запроса не обрывает опрос: следующий тик спрашивает снова', () => {
      setup();
      run(effects.pollRuns$);
      actions$.next(CiActions.opened());
      tick(0);
      requestsTo(pipelinesUrl(PROJECT_ID))[0]?.flush('boom', {
        status: 502,
        statusText: 'Bad Gateway',
      });

      tick(CI_POLL_INTERVAL_MS);
      const next = requestsTo(pipelinesUrl(PROJECT_ID));
      expect(next).toHaveLength(1);
      next[0]?.flush(response);

      expect(results).toEqual([
        CiActions.runsLoadFailed({ message: 'Сервер недоступен. Повторите попытку позже' }),
        CiActions.runsLoaded({ response }),
      ]);
    });

    it('без репозитория у проекта прогоны не запрашиваются', () => {
      setup({ projectId: PROJECT_ID, connection: null, connectionStatus: 'loaded' });
      run(effects.pollRuns$);
      actions$.next(CiActions.opened());

      tick(CI_POLL_INTERVAL_MS * 2);

      expect(requestsTo(pipelinesUrl(PROJECT_ID))).toHaveLength(0);
    });

    it('«Обновить» запрашивает сразу и отсчитывает интервал заново', () => {
      setup();
      run(effects.pollRuns$);
      actions$.next(CiActions.opened());
      tick(0);
      requestsTo(pipelinesUrl(PROJECT_ID)).forEach((req) => {
        req.flush(response);
      });
      tick(20_000);

      actions$.next(CiActions.refreshRequested());
      tick(0);
      const manual = requestsTo(pipelinesUrl(PROJECT_ID));
      expect(manual).toHaveLength(1);
      manual[0]?.flush(response);

      tick(CI_POLL_INTERVAL_MS - 1);
      expect(requestsTo(pipelinesUrl(PROJECT_ID))).toHaveLength(0);
      tick(1);
      const scheduled = requestsTo(pipelinesUrl(PROJECT_ID));
      expect(scheduled).toHaveLength(1);
      scheduled[0]?.flush(response);
    });

    it('новое подключение заменяет прогоны сразу, не дожидаясь тика', () => {
      setup();
      run(effects.pollRuns$);
      actions$.next(CiActions.opened());
      tick(0);
      requestsTo(pipelinesUrl(PROJECT_ID)).forEach((req) => {
        req.flush(response);
      });

      actions$.next(CiActions.connectSucceeded({ connection }));
      tick(0);

      const fresh = requestsTo(pipelinesUrl(PROJECT_ID));
      expect(fresh).toHaveLength(1);
      fresh[0]?.flush(response);
    });

    it('смена проекта отменяет запрос старого и опрашивает новый', () => {
      setup();
      run(effects.pollRuns$);
      actions$.next(CiActions.opened());
      tick(0);
      const [old] = requestsTo(pipelinesUrl(PROJECT_ID));

      setCi({ ...connectedState(), connectionStatus: 'loading', connection: null });
      expect(old?.cancelled).toBe(true);
      setCi(connectedState(OTHER_PROJECT_ID));
      tick(0);

      expect(requestsTo(pipelinesUrl(PROJECT_ID))).toHaveLength(0);
      const fresh = requestsTo(pipelinesUrl(OTHER_PROJECT_ID));
      expect(fresh).toHaveLength(1);
      fresh[0]?.flush(response);
      tick(CI_POLL_INTERVAL_MS);
      expect(requestsTo(pipelinesUrl(PROJECT_ID))).toHaveLength(0);
      requestsTo(pipelinesUrl(OTHER_PROJECT_ID)).forEach((req) => {
        req.flush(response);
      });
    });
  });
});
