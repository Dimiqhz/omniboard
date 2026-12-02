import type { CiConnection, PipelineRun, PipelinesResponse } from '@omniboard/contracts';
import { CiActions } from './ci.actions';
import { ciFeature, initialCiState, type CiState } from './ci.feature';

const PROJECT_ID = '5a7e1d93-2c48-4f60-a8b5-3d9c0e7f1624';
const OTHER_PROJECT_ID = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';

const connection: CiConnection = {
  id: '7c3d2e41-5f60-4a97-8b18-2e9d0a4c6f35',
  projectId: PROJECT_ID,
  provider: 'github',
  repository: 'devstand24/omniboard',
  createdAt: '2026-12-01T09:00:00.000Z',
};
const runOf = (id: string, status: PipelineRun['status']): PipelineRun => ({
  id,
  status,
  durationSeconds: status === 'success' ? 95 : null,
  branch: 'feat/card-move-rollback',
  commitSha: '4f2a9c1d',
  commitMessage: 'OMNI-142: откат переноса карточки',
  webUrl: null,
  startedAt: '2026-12-01T10:41:00.000Z',
  cardKeys: [],
  cards: [],
});
const response: PipelinesResponse = {
  runs: [
    runOf('1', 'success'),
    runOf('2', 'success'),
    runOf('3', 'failed'),
    runOf('4', 'queued'),
    runOf('5', 'running'),
  ],
  source: 'demo',
  fetchedAt: '2026-12-01T10:44:00.000Z',
};

const reduce = ciFeature.reducer;
const opened: CiState = reduce(initialCiState, CiActions.opened());
const withProject: CiState = reduce(
  opened,
  CiActions.projectsLoaded({
    projects: [
      { id: PROJECT_ID, key: 'OMNI', name: 'OmniBoard' },
      { id: OTHER_PROJECT_ID, key: 'DEV', name: 'DevStand' },
    ],
  }),
);
const connected: CiState = reduce(withProject, CiActions.connectionLoaded({ connection }));
const withRuns: CiState = reduce(connected, CiActions.runsLoaded({ response }));

describe('ciFeature reducer', () => {
  it('opened: сбрасывает прошлые данные и начинает загрузку проектов', () => {
    expect(reduce(withRuns, CiActions.opened())).toEqual({
      ...initialCiState,
      projectsStatus: 'loading',
    });
  });

  it('projectsLoaded: выбирает первый проект и ждёт ответ о подключении', () => {
    expect(withProject.projectId).toBe(PROJECT_ID);
    expect(withProject.projectsStatus).toBe('loaded');
    expect(withProject.connectionStatus).toBe('loading');
  });

  it('projectsLoaded без проектов: проект не выбран, подключение не запрашивается', () => {
    const state = reduce(opened, CiActions.projectsLoaded({ projects: [] }));

    expect(state.projectId).toBeNull();
    expect(state.connectionStatus).toBe('idle');
  });

  it('projectsLoaded: выбранный проект остаётся, пока он есть в списке', () => {
    const switched = reduce(withProject, CiActions.projectChanged({ projectId: OTHER_PROJECT_ID }));
    const reloaded = reduce(switched, CiActions.projectsLoaded({ projects: withProject.projects }));

    expect(reloaded.projectId).toBe(OTHER_PROJECT_ID);
  });

  it('projectsLoadFailed: ошибка и статус failed', () => {
    const state = reduce(opened, CiActions.projectsLoadFailed({ message: 'нет связи' }));

    expect(state.projectsStatus).toBe('failed');
    expect(state.projectsError).toBe('нет связи');
  });

  it('projectChanged: прогоны и подключение прошлого проекта не остаются на экране', () => {
    const state = reduce(withRuns, CiActions.projectChanged({ projectId: OTHER_PROJECT_ID }));

    expect(state).toMatchObject({
      projectId: OTHER_PROJECT_ID,
      connection: null,
      connectionStatus: 'loading',
      runs: [],
      source: null,
      fetchedAt: null,
      runsStatus: 'idle',
    });
  });

  it('connectionLoaded с репозиторием: прогоны загружаются', () => {
    expect(connected).toMatchObject({
      connection,
      connectionStatus: 'loaded',
      runsStatus: 'loading',
    });
  });

  it('connectionLoaded без репозитория: прогонов нет и не ожидаются', () => {
    const state = reduce(withProject, CiActions.connectionLoaded({ connection: null }));

    expect(state).toMatchObject({
      connection: null,
      connectionStatus: 'loaded',
      runsStatus: 'idle',
    });
  });

  it('connectionLoadFailed: ошибка и статус failed', () => {
    const state = reduce(withProject, CiActions.connectionLoadFailed({ message: 'нет прав' }));

    expect(state).toMatchObject({ connectionStatus: 'failed', connectionError: 'нет прав' });
  });

  it('connectSucceeded: новый репозиторий заменяет прежний вместе с его прогонами', () => {
    const replaced: CiConnection = { ...connection, provider: 'gitlab', repository: 'acme/a/b' };
    const state = reduce(withRuns, CiActions.connectSucceeded({ connection: replaced }));

    expect(state).toMatchObject({
      connection: replaced,
      connectionStatus: 'loaded',
      runs: [],
      source: null,
      fetchedAt: null,
      runsStatus: 'loading',
    });
  });

  it('refreshRequested: прогоны остаются на экране, пока грузятся новые', () => {
    const state = reduce(withRuns, CiActions.refreshRequested());

    expect(state.runsStatus).toBe('loading');
    expect(state.runs).toEqual(response.runs);
  });

  it('runsLoaded: прогоны, источник и время ответа сервера', () => {
    expect(withRuns).toMatchObject({
      runs: response.runs,
      source: 'demo',
      fetchedAt: response.fetchedAt,
      runsStatus: 'loaded',
      runsError: null,
    });
  });

  it('runsLoadFailed: прежние прогоны остаются, ошибка видна', () => {
    const state = reduce(withRuns, CiActions.runsLoadFailed({ message: 'сервер недоступен' }));

    expect(state).toMatchObject({ runsStatus: 'failed', runsError: 'сервер недоступен' });
    expect(state.runs).toEqual(response.runs);
  });

  it('runsLoaded после ошибки: ошибка снимается', () => {
    const failed = reduce(withRuns, CiActions.runsLoadFailed({ message: 'сервер недоступен' }));

    expect(reduce(failed, CiActions.runsLoaded({ response })).runsError).toBeNull();
  });
});

describe('ciFeature selectors', () => {
  const root = (ci: CiState): { ci: CiState } => ({ ci });

  it('selectPollingProjectId: проект с подключённым репозиторием', () => {
    expect(ciFeature.selectPollingProjectId(root(connected))).toBe(PROJECT_ID);
  });

  it.each([
    [
      'проект без репозитория',
      reduce(withProject, CiActions.connectionLoaded({ connection: null })),
    ],
    ['подключение ещё грузится', withProject],
    [
      'подключение не загрузилось',
      reduce(withProject, CiActions.connectionLoadFailed({ message: 'x' })),
    ],
  ])('selectPollingProjectId: %s — опрашивать нечего', (_name, state) => {
    expect(ciFeature.selectPollingProjectId(root(state))).toBeNull();
  });

  it('selectStatusCounts: считает прогоны по статусам, пустые статусы не показывает', () => {
    expect(ciFeature.selectStatusCounts(root(withRuns))).toEqual([
      { status: 'queued', count: 1 },
      { status: 'running', count: 1 },
      { status: 'success', count: 2 },
      { status: 'failed', count: 1 },
    ]);
  });
});
