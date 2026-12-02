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
import type { FlowReport } from '@omniboard/contracts';
import { Subject } from 'rxjs';
import { API_ORIGIN } from '../auth/api-origin.token';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import { ANALYTICS_NOW } from './analytics-now.token';
import { AnalyticsActions } from './analytics.actions';
import { ANALYTICS_FILTER_DEBOUNCE_MS, AnalyticsEffects } from './analytics.effects';
import { initialAnalyticsState, type AnalyticsState } from './analytics.feature';

const API = 'https://api.omniboard.devstand24.ru';
const ORGANIZATION_ID = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';
const PROJECT_ID = '5a7e1d93-2c48-4f60-a8b5-3d9c0e7f1624';
const OTHER_PROJECT_ID = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const ROLE_ID = '7c3d2e41-5f60-4a97-8b18-2e9d0a4c6f35';
const NOW = new Date('2026-11-27T09:40:00Z');
const FLOW_URL = `${API}/organizations/${ORGANIZATION_ID}/analytics/flow`;
const ROLES_URL = `${API}/organizations/${ORGANIZATION_ID}/roles`;
const PROJECTS_URL = `${API}/projects`;
const LOADED_AT = NOW.toISOString();

const report: FlowReport = {
  from: '2026-10-03',
  to: '2026-11-27',
  columns: [],
  throughput: { daily: [], weekly: [] },
  leadTime: { count: 0, medianHours: null, p85Hours: null, averageHours: null },
  cycleTime: { count: 0, medianHours: null, p85Hours: null, averageHours: null },
  cumulativeFlow: { dates: [], series: [] },
  wipByColumn: [],
  byAssignee: [],
};

describe('AnalyticsEffects', () => {
  let actions$: Subject<Action>;
  let effects: AnalyticsEffects;
  let http: HttpTestingController;
  let store: MockStore<{ analytics: AnalyticsState }>;
  let current: AnalyticsState;

  function setup(state: Partial<AnalyticsState> = { projectId: PROJECT_ID }): void {
    actions$ = new Subject<Action>();
    current = { ...initialAnalyticsState, ...state };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideMockActions(() => actions$),
        provideMockStore({ initialState: { analytics: current } }),
        { provide: API_ORIGIN, useValue: API },
        { provide: ANALYTICS_NOW, useValue: () => NOW },
        AnalyticsEffects,
      ],
    });
    TestBed.inject(CurrentOrganization).select(ORGANIZATION_ID);
    effects = TestBed.inject(AnalyticsEffects);
    http = TestBed.inject(HttpTestingController);
    store = TestBed.inject<MockStore<{ analytics: AnalyticsState }>>(MockStore);
  }

  function changeFilters(change: Partial<AnalyticsState>): void {
    current = { ...current, ...change };
    store.setState({ analytics: current });
  }

  const pause = (): void => {
    vi.advanceTimersByTime(ANALYTICS_FILTER_DEBOUNCE_MS);
  };

  const flowRequests = (): TestRequest[] => http.match((request) => request.url === FLOW_URL);

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });

  describe('loadReport$', () => {
    it('после паузы запрашивает период и проект из фильтров, ответ разбирается по схеме', () => {
      setup();
      const results: Action[] = [];
      effects.loadReport$.subscribe((action) => results.push(action));

      expect(flowRequests()).toHaveLength(0);
      pause();
      const [request, ...rest] = flowRequests();

      expect(rest).toHaveLength(0);
      expect(request?.request.method).toBe('GET');
      expect(request?.request.params.get('projectId')).toBe(PROJECT_ID);
      expect(request?.request.params.get('from')).toBe('2026-10-03');
      expect(request?.request.params.get('to')).toBe('2026-11-27');
      expect(request?.request.params.has('roleId')).toBe(false);
      request?.flush(report);

      expect(results).toEqual([
        AnalyticsActions.reportRequested(),
        AnalyticsActions.reportLoaded({ report, loadedAt: LOADED_AT }),
      ]);
    });

    it('без выбранного проекта запросов нет', () => {
      setup({ projectId: null });
      effects.loadReport$.subscribe();

      pause();

      expect(flowRequests()).toHaveLength(0);
    });

    it('смена фильтра даёт один новый запрос, команда уходит параметром roleId', () => {
      setup();
      effects.loadReport$.subscribe();
      pause();
      flowRequests()[0]?.flush(report);

      changeFilters({ period: 'weeks4', roleId: ROLE_ID });
      pause();
      const requests = flowRequests();

      expect(requests).toHaveLength(1);
      expect(requests[0]?.request.params.get('from')).toBe('2026-10-31');
      expect(requests[0]?.request.params.get('roleId')).toBe(ROLE_ID);
      requests[0]?.flush(report);
    });

    it('серия быстрых смен фильтров укладывается в паузу и даёт один запрос с последними значениями', () => {
      setup();
      effects.loadReport$.subscribe();
      pause();
      flowRequests()[0]?.flush(report);

      changeFilters({ period: 'weeks4' });
      vi.advanceTimersByTime(ANALYTICS_FILTER_DEBOUNCE_MS - 1);
      changeFilters({ period: 'quarter' });
      vi.advanceTimersByTime(ANALYTICS_FILTER_DEBOUNCE_MS - 1);
      changeFilters({ projectId: OTHER_PROJECT_ID });
      pause();
      const requests = flowRequests();

      expect(requests).toHaveLength(1);
      expect(requests[0]?.request.params.get('projectId')).toBe(OTHER_PROJECT_ID);
      expect(requests[0]?.request.params.get('from')).toBe('2026-08-29');
      requests[0]?.flush(report);
    });

    it('новый фильтр отменяет запрос в пути: ответ на старый фильтр не доходит до состояния', () => {
      setup();
      const results: Action[] = [];
      effects.loadReport$.subscribe((action) => results.push(action));
      pause();
      const stale = flowRequests()[0];

      changeFilters({ period: 'quarter' });
      pause();
      const fresh = flowRequests()[0];

      expect(stale?.cancelled).toBe(true);
      expect(fresh?.cancelled).toBe(false);
      fresh?.flush({ ...report, from: '2026-08-29' });
      expect(
        results.filter((action) => action.type === AnalyticsActions.reportLoaded.type),
      ).toEqual([
        AnalyticsActions.reportLoaded({
          report: { ...report, from: '2026-08-29' },
          loadedAt: LOADED_AT,
        }),
      ]);
    });

    it('те же значения фильтров второй раз запроса не дают', () => {
      setup();
      effects.loadReport$.subscribe();
      pause();
      flowRequests()[0]?.flush(report);

      changeFilters({ projectsStatus: 'loaded' });
      pause();

      expect(flowRequests()).toHaveLength(0);
    });

    it('ошибка сервера — сообщение для человека, а не тело ответа', () => {
      setup();
      const results: Action[] = [];
      effects.loadReport$.subscribe((action) => results.push(action));
      pause();

      flowRequests()[0]?.flush(
        { error: { code: 'INTERNAL', message: 'stack trace' } },
        { status: 500, statusText: 'Server Error' },
      );

      expect(results).toEqual([
        AnalyticsActions.reportRequested(),
        AnalyticsActions.reportLoadFailed({
          message: 'Сервер недоступен. Повторите попытку позже',
        }),
      ]);
    });

    it('ответ не по контракту — ошибка, а не отчёт', () => {
      setup();
      const results: Action[] = [];
      effects.loadReport$.subscribe((action) => results.push(action));
      pause();

      flowRequests()[0]?.flush({ ...report, extra: true });

      expect(results.map((action) => action.type)).toEqual([
        AnalyticsActions.reportRequested.type,
        AnalyticsActions.reportLoadFailed.type,
      ]);
    });

    it('«Повторить» запрашивает снова с теми же фильтрами, хотя они не менялись', () => {
      setup();
      effects.loadReport$.subscribe();
      pause();
      flowRequests()[0]?.flush({}, { status: 500, statusText: 'Server Error' });

      actions$.next(AnalyticsActions.retryRequested());
      const requests = flowRequests();

      expect(requests).toHaveLength(1);
      expect(requests[0]?.request.params.get('projectId')).toBe(PROJECT_ID);
      requests[0]?.flush(report);
    });
  });

  describe('loadPreviousReport$', () => {
    it('запрашивает период той же длины вплотную перед текущим', () => {
      setup();
      const results: Action[] = [];
      effects.loadPreviousReport$.subscribe((action) => results.push(action));

      pause();
      const request = flowRequests()[0];

      expect(request?.request.params.get('from')).toBe('2026-08-08');
      expect(request?.request.params.get('to')).toBe('2026-10-02');
      request?.flush(report);
      expect(results).toEqual([AnalyticsActions.previousReportLoaded({ report })]);
    });

    it('отказ сервера не ломает страницу: только отметка, что сравнения нет', () => {
      setup();
      const results: Action[] = [];
      effects.loadPreviousReport$.subscribe((action) => results.push(action));
      pause();

      flowRequests()[0]?.flush({}, { status: 500, statusText: 'Server Error' });

      expect(results).toEqual([AnalyticsActions.previousReportLoadFailed()]);
    });

    it('смена фильтра отменяет запрос предыдущего периода в пути', () => {
      setup();
      effects.loadPreviousReport$.subscribe();
      pause();
      const stale = flowRequests()[0];

      changeFilters({ period: 'weeks4' });
      pause();

      expect(stale?.cancelled).toBe(true);
      flowRequests()[0]?.flush(report);
    });
  });

  describe('справочники', () => {
    it('opened: проекты текущей организации из GET /projects', () => {
      setup();
      const results: Action[] = [];
      effects.loadProjects$.subscribe((action) => results.push(action));

      actions$.next(AnalyticsActions.opened());
      http.expectOne(PROJECTS_URL).flush({
        items: [
          {
            id: PROJECT_ID,
            organizationId: ORGANIZATION_ID,
            key: 'OMNI',
            name: 'OmniBoard',
            boards: [],
          },
          { id: OTHER_PROJECT_ID, organizationId: PROJECT_ID, key: 'X', name: 'Чужой', boards: [] },
        ],
      });

      expect(results).toEqual([
        AnalyticsActions.projectsLoaded({
          projects: [{ id: PROJECT_ID, key: 'OMNI', name: 'OmniBoard' }],
        }),
      ]);
    });

    it('opened: ошибка списка проектов — сообщение', () => {
      setup();
      const results: Action[] = [];
      effects.loadProjects$.subscribe((action) => results.push(action));

      actions$.next(AnalyticsActions.opened());
      http.expectOne(PROJECTS_URL).flush({}, { status: 403, statusText: 'Forbidden' });

      expect(results).toEqual([
        AnalyticsActions.projectsLoadFailed({ message: 'Недостаточно прав для этого действия' }),
      ]);
    });

    it('opened: список проектов не по схеме контракта — ошибка, а не пустой список', () => {
      setup();
      const results: Action[] = [];
      effects.loadProjects$.subscribe((action) => results.push(action));

      actions$.next(AnalyticsActions.opened());
      http.expectOne(PROJECTS_URL).flush({ items: [{ id: 'не-uuid', key: 'OMNI' }] });

      expect(results).toEqual([
        AnalyticsActions.projectsLoadFailed({
          message: 'Не удалось выполнить действие. Повторите попытку',
        }),
      ]);
    });

    it('opened: команды — это роли организации, берутся только id и название', () => {
      setup();
      const results: Action[] = [];
      effects.loadTeams$.subscribe((action) => results.push(action));

      actions$.next(AnalyticsActions.opened());
      http.expectOne(ROLES_URL).flush({
        items: [
          {
            id: ROLE_ID,
            name: 'Разработка',
            permissions: [],
            memberCount: 4,
            createdAt: '2026-11-01T00:00:00.000Z',
          },
        ],
      });

      expect(results).toEqual([
        AnalyticsActions.teamsLoaded({ teams: [{ id: ROLE_ID, name: 'Разработка' }] }),
      ]);
    });

    it('opened: не вышло прочитать роли — фильтр «Команда» просто пуст', () => {
      setup();
      const results: Action[] = [];
      effects.loadTeams$.subscribe((action) => results.push(action));

      actions$.next(AnalyticsActions.opened());
      http.expectOne(ROLES_URL).flush({}, { status: 403, statusText: 'Forbidden' });

      expect(results).toEqual([AnalyticsActions.teamsLoadFailed()]);
    });
  });
});
