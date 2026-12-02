import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideEffects } from '@ngrx/effects';
import { provideState, provideStore } from '@ngrx/store';
import type { CiConnection, PipelineRun, PipelinesResponse } from '@omniboard/contracts';
import { API_ORIGIN } from '../auth/api-origin.token';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import {
  CI_DEMO_SOURCE_TEXT,
  CI_FAILED_TITLE,
  CI_LOADING_TEXT,
  CI_NO_CARD_TEXT,
  CI_NO_PROJECTS_TEXT,
  CI_NO_RUNS_TEXT,
  CI_NOT_CONNECTED_TEXT,
  CiPageComponent,
} from './ci-page.component';
import { CI_POLL_INTERVAL_MS, CiEffects } from './ci.effects';
import { ciFeature } from './ci.feature';
import { ConnectRepositoryDialogComponent } from './connect-repository-dialog.component';

const API = 'https://api.omniboard.devstand24.ru';
const ORGANIZATION_ID = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';
const PROJECT_ID = '5a7e1d93-2c48-4f60-a8b5-3d9c0e7f1624';
const SECOND_PROJECT_ID = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const CARD_ID = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';
const PIPELINES_URL = `${API}/projects/${PROJECT_ID}/pipelines`;
const CONNECTION_URL = `${API}/projects/${PROJECT_ID}/ci-connection`;

const connection: CiConnection = {
  id: '7c3d2e41-5f60-4a97-8b18-2e9d0a4c6f35',
  projectId: PROJECT_ID,
  provider: 'github',
  repository: 'devstand24/omniboard',
  createdAt: '2026-12-01T09:00:00.000Z',
};
const successRun: PipelineRun = {
  id: '1234',
  status: 'success',
  durationSeconds: 3723,
  branch: 'feat/card-move-rollback',
  commitSha: '4f2a9c1d5e7b',
  commitMessage: 'OMNI-142: откат переноса карточки',
  webUrl: 'https://github.com/devstand24/omniboard/actions/runs/1234',
  startedAt: '2026-12-01T10:41:00.000Z',
  cardKeys: ['OMNI-142', 'OMNI-9'],
  cards: [{ id: CARD_ID, title: 'Откат переноса карточки' }],
};
const runningRun: PipelineRun = {
  ...successRun,
  id: '1235',
  status: 'running',
  durationSeconds: null,
  commitSha: null,
  webUrl: null,
  cardKeys: [],
  cards: [],
};
const response = (overrides: Partial<PipelinesResponse> = {}): PipelinesResponse => ({
  runs: [successRun, runningRun],
  source: 'github',
  fetchedAt: '2026-12-01T10:44:00.000Z',
  ...overrides,
});

describe('CiPageComponent', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<CiPageComponent>;
  let element: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      imports: [CiPageComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideStore(),
        provideState(ciFeature),
        provideEffects(CiEffects),
        { provide: API_ORIGIN, useValue: API },
      ],
    });
    TestBed.inject(CurrentOrganization).select(ORGANIZATION_ID);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
    http.verify();
  });

  const text = (): string => element.textContent.replace(/\s+/g, ' ');
  const pipelineRequests = (): ReturnType<HttpTestingController['match']> =>
    http.match((request) => request.url === PIPELINES_URL);

  function open(
    projects = [
      { id: PROJECT_ID, name: 'OmniBoard' },
      { id: SECOND_PROJECT_ID, name: 'DevStand' },
    ],
  ): void {
    fixture = TestBed.createComponent(CiPageComponent);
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
    fixture.detectChanges();
  }

  function showRuns(body: PipelinesResponse = response()): void {
    open();
    http.expectOne(CONNECTION_URL).flush(connection);
    fixture.detectChanges();
    vi.advanceTimersByTime(0);
    pipelineRequests()[0]?.flush(body);
    fixture.detectChanges();
  }

  function showNotConnected(): void {
    open();
    http
      .expectOne(CONNECTION_URL)
      .flush({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404, statusText: 'x' });
    fixture.detectChanges();
  }

  it('пока ответов нет, показывает «загрузка»', () => {
    open();

    expect(text()).toContain(CI_LOADING_TEXT);
    expect(text()).toContain('Проект:');
    http.expectOne(CONNECTION_URL).flush(connection);
  });

  it('метка «Демо-источник: токен не задан» видна при source: demo', () => {
    showRuns(response({ source: 'demo' }));

    expect(element.querySelector('.demo-mark')?.textContent.trim()).toBe(CI_DEMO_SOURCE_TEXT);
    expect(text()).toContain('Демо-источник: токен не задан');
  });

  it.each(['github', 'gitlab'] as const)('при source: %s метки нет', (source) => {
    showRuns(response({ source }));

    expect(element.querySelector('.demo-mark')).toBeNull();
    expect(text()).not.toContain('Демо-источник');
  });

  it('шапка: провайдер и репозиторий, время ответа сервера', () => {
    showRuns();

    expect(text()).toContain('Источник: GitHub, devstand24/omniboard');
    expect(text()).toMatch(/Обновлено .*\d{2}:\d{2}/);
  });

  it('строка прогона: статус текстом, длительность ч:мм:сс, ветка, короткий SHA, сообщение, карточки', () => {
    showRuns();

    const [first] = Array.from(element.querySelectorAll('tbody tr'));
    const cells = Array.from(first?.querySelectorAll('td') ?? []).map((cell) =>
      cell.textContent.replace(/\s+/g, ' ').trim(),
    );
    const commit = Array.from(first?.querySelectorAll('.commit > *') ?? []).map((part) =>
      part.textContent.trim(),
    );
    expect(commit).toEqual(['OMNI-142: откат переноса карточки', 'feat/card-move-rollback']);
    expect(cells[1]).toBe('Прошла');
    expect(cells[2]).toBe('4f2a9c1');
    expect(cells[3]).toBe('1:02:03');
    const cardParts = Array.from(first?.querySelectorAll('td')[5]?.children ?? []).map((part) =>
      part.textContent.trim(),
    );
    expect(cardParts).toEqual(['OMNI-142, OMNI-9', 'Откат переноса карточки']);
    expect(first?.querySelector('.status')?.classList.contains('status-success')).toBe(true);
  });

  it('прогон без карточки, без SHA и без длительности', () => {
    showRuns();

    const second = element.querySelectorAll('tbody tr')[1];
    const cells = Array.from(second?.querySelectorAll('td') ?? []).map((cell) =>
      cell.textContent.replace(/\s+/g, ' ').trim(),
    );
    expect(cells[1]).toBe('Выполняется');
    expect(cells[2]).toBe('—');
    expect(cells[3]).toBe('—');
    expect(cells[5]).toBe(CI_NO_CARD_TEXT);
    expect(second?.querySelector('.status')?.classList.contains('status-running')).toBe(true);
  });

  it('ссылка «Открыть» ведёт на webUrl и открывается безопасно', () => {
    showRuns();

    const link = element.querySelector('tbody tr a');
    expect(link?.textContent.trim()).toBe('Открыть');
    expect(link?.getAttribute('href')).toBe(successRun.webUrl);
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('при webUrl: null ссылки в строке нет', () => {
    showRuns();

    const second = element.querySelectorAll('tbody tr')[1];
    expect(second?.querySelector('a')).toBeNull();
    expect(element.querySelectorAll('tbody a')).toHaveLength(1);
  });

  it('сводка по статусам: счётчики только непустых статусов', () => {
    showRuns();

    const items = Array.from(element.querySelectorAll('.strip li')).map((item) =>
      Array.from(item.children)
        .map((part) => part.textContent.trim())
        .join(' '),
    );
    expect(items).toEqual(['1 выполняется', '1 прошли']);
  });

  it('ответ без прогонов: «пока нет прогонов», таблицы нет', () => {
    showRuns(response({ runs: [] }));

    expect(text()).toContain(CI_NO_RUNS_TEXT);
    expect(element.querySelector('table')).toBeNull();
  });

  it('проект без репозитория: «не подключён», опроса нет', () => {
    showNotConnected();

    expect(text()).toContain(CI_NOT_CONNECTED_TEXT);
    expect(text()).toContain('Источник не подключён');
    expect(element.querySelector('table')).toBeNull();
    vi.advanceTimersByTime(CI_POLL_INTERVAL_MS * 2);
    expect(pipelineRequests()).toHaveLength(0);
  });

  it('«Подключить репозиторий» открывает форму подключения', () => {
    showNotConnected();
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open');
    open.mockReturnValue(undefined as never);

    const button = Array.from(element.querySelectorAll('.empty button')).find((item) =>
      item.textContent.includes('Подключить репозиторий'),
    );
    (button as HTMLButtonElement).click();

    expect(open).toHaveBeenCalledWith(ConnectRepositoryDialogComponent);
  });

  it('нет проектов в организации', () => {
    open([]);

    expect(text()).toContain(CI_NO_PROJECTS_TEXT);
  });

  it('ошибка загрузки подключения: сообщение и «Повторить» повторяет запрос', () => {
    open();
    http.expectOne(CONNECTION_URL).flush(null, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();

    expect(text()).toContain(CI_FAILED_TITLE);
    expect(text()).toContain('Недостаточно прав для этого действия');
    (element.querySelector('.banner button') as HTMLButtonElement).click();
    http.expectOne(CONNECTION_URL).flush(connection);
  });

  it('ошибка опроса: сообщение над прежними прогонами, следующий тик обновляет', () => {
    showRuns();

    vi.advanceTimersByTime(CI_POLL_INTERVAL_MS);
    pipelineRequests()[0]?.flush('x', { status: 502, statusText: 'Bad Gateway' });
    fixture.detectChanges();

    expect(element.querySelector('.banner')?.textContent).toContain(CI_FAILED_TITLE);
    expect(element.querySelectorAll('tbody tr')).toHaveLength(2);
    vi.advanceTimersByTime(CI_POLL_INTERVAL_MS);
    pipelineRequests()[0]?.flush(response());
    fixture.detectChanges();
    expect(element.querySelector('.banner')).toBeNull();
  });

  it('«Обновить» запрашивает прогоны сразу', () => {
    showRuns();

    const refresh = Array.from(element.querySelectorAll('.page-head button')).find((item) =>
      item.textContent.includes('Обновить'),
    );
    (refresh as HTMLButtonElement).click();
    vi.advanceTimersByTime(0);

    const requests = pipelineRequests();
    expect(requests).toHaveLength(1);
    requests[0]?.flush(response());
  });

  it('смена проекта: прогоны прежнего проекта исчезают, спрашивается подключение нового', () => {
    showRuns();
    const select = element.querySelector('select') as HTMLSelectElement;

    select.value = SECOND_PROJECT_ID;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(element.querySelector('table')).toBeNull();
    http
      .expectOne(`${API}/projects/${SECOND_PROJECT_ID}/ci-connection`)
      .flush({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404, statusText: 'x' });
  });

  it('уход со страницы останавливает опрос', () => {
    showRuns();

    fixture.destroy();
    vi.advanceTimersByTime(CI_POLL_INTERVAL_MS * 3);

    expect(pipelineRequests()).toHaveLength(0);
  });
});
