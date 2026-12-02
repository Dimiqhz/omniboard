import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { Component, input } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideEffects } from '@ngrx/effects';
import { provideState, provideStore } from '@ngrx/store';
import type { FlowReport } from '@omniboard/contracts';
import { API_ORIGIN } from '../auth/api-origin.token';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import {
  ANALYTICS_EMPTY_TEXT,
  ANALYTICS_FAILED_TITLE,
  ANALYTICS_LOADING_TEXT,
  ANALYTICS_NO_PROJECTS_TEXT,
  AnalyticsPageComponent,
} from './analytics-page.component';
import { ANALYTICS_NOW } from './analytics-now.token';
import { ANALYTICS_FILTER_DEBOUNCE_MS, AnalyticsEffects } from './analytics.effects';
import { analyticsFeature } from './analytics.feature';
import type { FlowChartData, FlowChartOptions } from './chart/flow-chart-data';
import { FlowChartComponent } from './chart/flow-chart.component';

const API = 'https://api.omniboard.devstand24.ru';
const ORGANIZATION_ID = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';
const PROJECT_ID = '5a7e1d93-2c48-4f60-a8b5-3d9c0e7f1624';
const SECOND_PROJECT_ID = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const ROLE_ID = '7c3d2e41-5f60-4a97-8b18-2e9d0a4c6f35';
const FLOW_URL = `${API}/organizations/${ORGANIZATION_ID}/analytics/flow`;
const NOW = new Date('2026-11-27T09:40:00Z');
const CURRENT_TO = '2026-11-27';
const PREVIOUS_TO = '2026-10-02';

const PROGRESS = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const DONE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const BOARD = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const MAXIM = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

const report: FlowReport = {
  from: '2026-10-03',
  to: CURRENT_TO,
  columns: [
    { columnId: PROGRESS, boardId: BOARD, name: 'В работе', wipLimit: 2, isDone: false },
    { columnId: DONE, boardId: BOARD, name: 'Готово', wipLimit: null, isDone: true },
  ],
  throughput: { daily: [], weekly: [{ weekStart: '2026-11-23', completed: 26 }] },
  leadTime: { count: 4, medianHours: 120, p85Hours: 168, averageHours: 130 },
  cycleTime: { count: 4, medianHours: 81.6, p85Hours: 100, averageHours: 85 },
  cumulativeFlow: {
    dates: ['2026-11-27'],
    series: [
      { columnId: PROGRESS, counts: [3] },
      { columnId: DONE, counts: [26] },
    ],
  },
  wipByColumn: [{ columnId: PROGRESS, count: 3, wipLimit: 2 }],
  byAssignee: [
    {
      userId: MAXIM,
      displayName: 'Максим Одинцов',
      completed: 41,
      medianCycleTimeHours: 67,
      inProgress: 3,
    },
    { userId: null, displayName: null, completed: 9, medianCycleTimeHours: null, inProgress: 1 },
  ],
};
const emptyReport: FlowReport = {
  ...report,
  throughput: { daily: [], weekly: [{ weekStart: '2026-11-23', completed: 0 }] },
};
const previousReport: FlowReport = {
  ...report,
  cycleTime: { ...report.cycleTime, medianHours: 96 },
};

@Component({ selector: 'app-flow-chart', template: '<div class="chart-stub"></div>' })
class FlowChartStubComponent {
  readonly data = input.required<FlowChartData>();
  readonly options = input.required<FlowChartOptions>();
}

describe('AnalyticsPageComponent', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AnalyticsPageComponent>;
  let element: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      imports: [AnalyticsPageComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideStore(),
        provideState(analyticsFeature),
        provideEffects(AnalyticsEffects),
        { provide: API_ORIGIN, useValue: API },
        { provide: ANALYTICS_NOW, useValue: () => NOW },
      ],
    });
    TestBed.overrideComponent(AnalyticsPageComponent, {
      remove: { imports: [FlowChartComponent] },
      add: { imports: [FlowChartStubComponent] },
    });
    TestBed.inject(CurrentOrganization).select(ORGANIZATION_ID);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });

  const text = (): string => element.textContent.replace(/\s+/g, ' ');
  const flowRequests = (): TestRequest[] => http.match((request) => request.url === FLOW_URL);
  const byTo = (requests: TestRequest[], to: string): TestRequest | undefined =>
    requests.find((request) => request.request.params.get('to') === to);

  function pause(): void {
    vi.advanceTimersByTime(ANALYTICS_FILTER_DEBOUNCE_MS);
    fixture.detectChanges();
  }

  function open(
    projects = [
      { id: PROJECT_ID, name: 'OmniBoard' },
      { id: SECOND_PROJECT_ID, name: 'DevStand' },
    ],
  ): void {
    fixture = TestBed.createComponent(AnalyticsPageComponent);
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    http.expectOne(`${API}/projects`).flush({
      items: projects.map(({ id, name }) => ({
        id,
        organizationId: ORGANIZATION_ID,
        key: 'OMNI',
        name,
        boards: [],
      })),
    });
    http.expectOne(`${API}/organizations/${ORGANIZATION_ID}/roles`).flush({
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
    fixture.detectChanges();
  }

  function showReport(current: FlowReport = report): void {
    open();
    pause();
    const requests = flowRequests();
    byTo(requests, PREVIOUS_TO)?.flush(previousReport);
    byTo(requests, CURRENT_TO)?.flush(current);
    fixture.detectChanges();
  }

  it('пока отчёта нет, показывает «загрузка»; фильтры уже на месте', () => {
    open();
    pause();

    expect(text()).toContain(ANALYTICS_LOADING_TEXT);
    expect(text()).toContain('Период:');
    expect(text()).toContain('Последние 4 недели');
    expect(text()).toContain('Проект:');
    expect(text()).toContain('Команда:');
    flowRequests().forEach((request) => {
      request.flush(report);
    });
  });

  it('метрики: время цикла, сравнение с прошлым периодом, lead time', () => {
    showReport();

    const metrics = Array.from(element.querySelectorAll('.metric')).map((metric) =>
      Array.from(metric.children).map((child) => child.textContent.trim()),
    );
    expect(metrics).toEqual([
      ['Время цикла, медиана', '3,4 дня', 'на 14 ч короче, чем за прошлые 8 недель'],
      ['Lead time, медиана', '5 дней', '85% карточек укладываются в 7 дней'],
    ]);
  });

  it('таблица исполнителей: человек, затем «Без исполнителя»; WIP с превышением лимита', () => {
    showReport();

    const rows = Array.from(element.querySelectorAll('tr.mat-mdc-row')).map((row) =>
      Array.from(row.querySelectorAll('td'))
        .map((cell) => cell.textContent.trim())
        .join(' '),
    );
    expect(rows).toEqual(['Максим Одинцов 41 2,8 дня 3', 'Без исполнителя 9 — 1']);
    expect(text()).toContain('В работе 3 из 2 — лимит превышен');
  });

  it('нет закрытых карточек — текст «пусто», без «Скачать CSV», с выходом к периоду и доске', () => {
    showReport(emptyReport);

    expect(text()).toContain(ANALYTICS_EMPTY_TEXT);
    expect(text()).toContain('Выбрать другой период');
    expect(text()).not.toContain('Скачать CSV');
    expect(text()).not.toContain('Накопительная диаграмма потока');
    const link = element.querySelector('a');
    expect(link?.textContent).toContain('Открыть доску');
  });

  it('«Выбрать другой период» переносит фокус на выбор периода', () => {
    showReport(emptyReport);
    const button = Array.from(element.querySelectorAll('button')).find((item) =>
      item.textContent.includes('Выбрать другой период'),
    );

    button?.click();

    expect(document.activeElement?.textContent).toContain('Последние 4 недели');
  });

  it('нет проектов — отдельный текст, запросов метрик нет', () => {
    open([]);
    pause();

    expect(text()).toContain(ANALYTICS_NO_PROJECTS_TEXT);
    expect(flowRequests()).toHaveLength(0);
  });

  it('ошибка расчёта: заголовок, сообщение и «Повторить» делает новый запрос', () => {
    open();
    pause();
    flowRequests().forEach((request) => {
      request.flush({}, { status: 500, statusText: 'Server Error' });
    });
    fixture.detectChanges();

    expect(text()).toContain(ANALYTICS_FAILED_TITLE);
    expect(text()).toContain('Сервер недоступен. Повторите попытку позже');
    const retry = Array.from(element.querySelectorAll('button')).find((item) =>
      item.textContent.includes('Повторить'),
    );
    retry?.click();
    const requests = flowRequests();

    expect(byTo(requests, CURRENT_TO)).toBeDefined();
    requests.forEach((request) => {
      request.flush(report);
    });
  });

  it('смена периода обновляет отчёт без перезагрузки: один новый запрос текущего периода', () => {
    showReport();
    const quarter = Array.from(element.querySelectorAll('button')).find(
      (item) => item.textContent.trim() === 'Квартал',
    );

    quarter?.click();
    pause();
    const requests = flowRequests();

    expect(
      requests.filter((request) => request.request.params.get('to') === CURRENT_TO),
    ).toHaveLength(1);
    expect(byTo(requests, CURRENT_TO)?.request.params.get('from')).toBe('2026-08-29');
    expect(quarter?.getAttribute('aria-pressed')).toBe('true');
    requests.forEach((request) => {
      request.flush(report);
    });
  });

  it('выбор проекта и команды уходит в запрос', () => {
    showReport();
    const [projectSelect, teamSelect] = Array.from(element.querySelectorAll('select'));

    if (projectSelect) projectSelect.value = SECOND_PROJECT_ID;
    projectSelect?.dispatchEvent(new Event('change'));
    pause();
    if (teamSelect) teamSelect.value = ROLE_ID;
    teamSelect?.dispatchEvent(new Event('change'));
    const afterProject = flowRequests();
    pause();
    const afterTeam = flowRequests();

    expect(byTo(afterProject, CURRENT_TO)?.request.params.get('projectId')).toBe(SECOND_PROJECT_ID);
    expect(byTo(afterProject, CURRENT_TO)?.request.params.has('roleId')).toBe(false);
    expect(byTo(afterTeam, CURRENT_TO)?.request.params.get('roleId')).toBe(ROLE_ID);
    afterProject.concat(afterTeam).forEach((request) => {
      if (!request.cancelled) request.flush(report);
    });
  });

  it('«Скачать CSV» отдаёт файл с BOM и данными отчёта', async () => {
    const createObjectURL = vi.fn<(blob: Blob) => string>().mockReturnValue('blob:report');
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    showReport();
    const exportButton = Array.from(element.querySelectorAll('button')).find((item) =>
      item.textContent.includes('Скачать CSV'),
    );

    exportButton?.click();

    const blob = createObjectURL.mock.calls[0]?.[0];
    const body = await blob?.text();
    expect(body?.startsWith('Раздел,Группа,Показатель,Значение')).toBe(true);
    expect(body).toContain('По исполнителям,Максим Одинцов,Закрыто,41');
    vi.restoreAllMocks();
  });
});
