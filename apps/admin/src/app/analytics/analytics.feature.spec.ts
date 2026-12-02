import type { FlowReport } from '@omniboard/contracts';
import { AnalyticsActions } from './analytics.actions';
import { analyticsFeature, initialAnalyticsState, type AnalyticsState } from './analytics.feature';

const BACKLOG = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PROGRESS = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const REVIEW = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const DONE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const BOARD = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const MAXIM = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const ALINA = '11111111-1111-4111-8111-111111111111';
const PROJECT = '5a7e1d93-2c48-4f60-a8b5-3d9c0e7f1624';
const OTHER_PROJECT = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const ROLE = '7c3d2e41-5f60-4a97-8b18-2e9d0a4c6f35';

const report: FlowReport = {
  from: '2026-11-01',
  to: '2026-11-03',
  columns: [
    { columnId: BACKLOG, boardId: BOARD, name: 'Бэклог', wipLimit: null, isDone: false },
    { columnId: PROGRESS, boardId: BOARD, name: 'В работе', wipLimit: 2, isDone: false },
    { columnId: REVIEW, boardId: BOARD, name: 'Ревью', wipLimit: null, isDone: false },
    { columnId: DONE, boardId: BOARD, name: 'Готово', wipLimit: null, isDone: true },
  ],
  throughput: {
    daily: [],
    weekly: [
      { weekStart: '2026-10-26', completed: 14 },
      { weekStart: '2026-11-02', completed: 17 },
    ],
  },
  leadTime: { count: 3, medianHours: 90, p85Hours: 120, averageHours: 95 },
  cycleTime: { count: 3, medianHours: 81.6, p85Hours: 100, averageHours: 85 },
  cumulativeFlow: {
    dates: ['2026-11-01', '2026-11-02', '2026-11-03'],
    series: [
      { columnId: DONE, counts: [1, 2, 4] },
      { columnId: BACKLOG, counts: [9, 8, 7] },
      { columnId: REVIEW, counts: [1, 1, 2] },
      { columnId: PROGRESS, counts: [3, 3, 2] },
    ],
  },
  wipByColumn: [
    { columnId: BACKLOG, count: 7, wipLimit: null },
    { columnId: PROGRESS, count: 3, wipLimit: 2 },
    { columnId: REVIEW, count: 2, wipLimit: 2 },
  ],
  byAssignee: [
    { userId: null, displayName: null, completed: 9, medianCycleTimeHours: null, inProgress: 1 },
    {
      userId: ALINA,
      displayName: 'Алина Рубцова',
      completed: 35,
      medianCycleTimeHours: 74,
      inProgress: 2,
    },
    {
      userId: MAXIM,
      displayName: 'Максим Одинцов',
      completed: 41,
      medianCycleTimeHours: 67,
      inProgress: 3,
    },
  ],
};

const reduce = (
  state: AnalyticsState,
  ...actions: Parameters<typeof analyticsFeature.reducer>[1][]
) => actions.reduce(analyticsFeature.reducer, state);

const rootOf = (analytics: AnalyticsState) => ({ analytics });

describe('analyticsFeature: редьюсер', () => {
  it('по умолчанию период — 8 недель, проект и команда не выбраны', () => {
    expect(initialAnalyticsState).toMatchObject({
      period: 'weeks8',
      projectId: null,
      roleId: null,
    });
  });

  it('после загрузки проектов выбирается первый, если выбранного нет', () => {
    const projects = [
      { id: PROJECT, key: 'OMNI', name: 'OmniBoard' },
      { id: OTHER_PROJECT, key: 'DS', name: 'DevStand' },
    ];

    const state = reduce(initialAnalyticsState, AnalyticsActions.projectsLoaded({ projects }));

    expect(state.projectId).toBe(PROJECT);
    expect(state.projectsStatus).toBe('loaded');
  });

  it('выбранный проект, который остался в списке, не сбрасывается; исчезнувший заменяется первым', () => {
    const projects = [{ id: PROJECT, key: 'OMNI', name: 'OmniBoard' }];

    const kept = reduce(
      { ...initialAnalyticsState, projectId: PROJECT },
      AnalyticsActions.projectsLoaded({ projects }),
    );
    const replaced = reduce(
      { ...initialAnalyticsState, projectId: OTHER_PROJECT },
      AnalyticsActions.projectsLoaded({ projects }),
    );

    expect(kept.projectId).toBe(PROJECT);
    expect(replaced.projectId).toBe(PROJECT);
  });

  it('пустой список проектов — проект не выбран', () => {
    const state = reduce(initialAnalyticsState, AnalyticsActions.projectsLoaded({ projects: [] }));

    expect(state.projectId).toBeNull();
  });

  it('ошибка проектов сохраняет сообщение', () => {
    const state = reduce(
      initialAnalyticsState,
      AnalyticsActions.projectsLoadFailed({ message: 'Сервер недоступен' }),
    );

    expect(state).toMatchObject({ projectsStatus: 'failed', projectsError: 'Сервер недоступен' });
  });

  it('команда, которой нет среди загруженных, сбрасывается; ошибка ролей очищает фильтр', () => {
    const chosen = { ...initialAnalyticsState, roleId: ROLE };

    const kept = reduce(
      chosen,
      AnalyticsActions.teamsLoaded({ teams: [{ id: ROLE, name: 'Разработка' }] }),
    );
    const dropped = reduce(chosen, AnalyticsActions.teamsLoaded({ teams: [] }));
    const failed = reduce(chosen, AnalyticsActions.teamsLoadFailed());

    expect(kept.roleId).toBe(ROLE);
    expect(dropped.roleId).toBeNull();
    expect(failed).toMatchObject({ roleId: null, teams: [] });
  });

  it('периоды, проект и команда меняются каждый своим действием', () => {
    const state = reduce(
      initialAnalyticsState,
      AnalyticsActions.periodChanged({ period: 'quarter' }),
      AnalyticsActions.projectChanged({ projectId: PROJECT }),
      AnalyticsActions.teamChanged({ roleId: ROLE }),
    );

    expect(state).toMatchObject({ period: 'quarter', projectId: PROJECT, roleId: ROLE });
  });

  it('запрос отчёта ставит загрузку и сбрасывает сравнение, прежний отчёт остаётся на экране', () => {
    const loaded = reduce(
      initialAnalyticsState,
      AnalyticsActions.reportLoaded({ report, loadedAt: '2026-11-27T09:40:00.000Z' }),
      AnalyticsActions.previousReportLoaded({ report }),
    );

    const state = reduce(loaded, AnalyticsActions.reportRequested());

    expect(state).toMatchObject({
      reportStatus: 'loading',
      previousCycleMedianHours: null,
      report,
    });
  });

  it('ошибка отчёта убирает отчёт и держит сообщение', () => {
    const state = reduce(
      initialAnalyticsState,
      AnalyticsActions.reportLoaded({ report, loadedAt: '2026-11-27T09:40:00.000Z' }),
      AnalyticsActions.reportLoadFailed({ message: 'Сервер недоступен' }),
    );

    expect(state).toMatchObject({
      report: null,
      reportStatus: 'failed',
      reportError: 'Сервер недоступен',
    });
  });

  it('прошлый период даёт только медиану времени цикла', () => {
    const previous = { ...report, cycleTime: { ...report.cycleTime, medianHours: 96 } };

    const state = reduce(
      initialAnalyticsState,
      AnalyticsActions.previousReportLoaded({ report: previous }),
    );

    expect(state.previousCycleMedianHours).toBe(96);
  });
});

describe('analyticsFeature: селекторы рядов графиков', () => {
  const loaded = reduce(
    initialAnalyticsState,
    AnalyticsActions.reportLoaded({ report, loadedAt: '2026-11-27T09:40:00.000Z' }),
  );

  it('без отчёта графиков и строк нет', () => {
    const root = rootOf(initialAnalyticsState);

    expect(analyticsFeature.selectThroughputChart(root)).toBeNull();
    expect(analyticsFeature.selectCumulativeFlowChart(root)).toBeNull();
    expect(analyticsFeature.selectWipRows(root)).toEqual([]);
    expect(analyticsFeature.selectAssigneeRows(root)).toEqual([]);
    expect(analyticsFeature.selectHasNoCompletedCards(root)).toBe(false);
  });

  it('закрыто за неделю: подписи — дата начала недели «дд.мм», значения — число закрытых', () => {
    expect(analyticsFeature.selectThroughputChart(rootOf(loaded))).toEqual({
      labels: ['26.10', '02.11'],
      datasets: [{ label: 'Закрыто', values: [14, 17], color: 'accent-fill' }],
    });
  });

  it('CFD: «Готово» первой у оси, остальные колонки в обратном порядке доски, значения по id колонки', () => {
    const chart = analyticsFeature.selectCumulativeFlowChart(rootOf(loaded));

    expect(chart?.labels).toEqual(['01.11', '02.11', '03.11']);
    expect(chart?.datasets.map((dataset) => dataset.label)).toEqual([
      'Готово',
      'Ревью',
      'В работе',
      'Бэклог',
    ]);
    expect(chart?.datasets.map((dataset) => dataset.values)).toEqual([
      [1, 2, 4],
      [1, 1, 2],
      [3, 3, 2],
      [9, 8, 7],
    ]);
    expect(chart?.datasets[0]?.color).toBe('status-success');
  });

  it('CFD: у соседних колонок разные цвета', () => {
    const colors = analyticsFeature
      .selectCumulativeFlowChart(rootOf(loaded))
      ?.datasets.map((dataset) => dataset.color);

    expect(new Set(colors).size).toBe(colors?.length);
  });

  it('CFD: у колонки без ряда в ответе значений нет, а не падение', () => {
    const withoutSeries = {
      ...loaded,
      report: { ...report, cumulativeFlow: { ...report.cumulativeFlow, series: [] } },
    };

    const chart = analyticsFeature.selectCumulativeFlowChart(rootOf(withoutSeries));

    expect(chart?.datasets.every((dataset) => dataset.values.length === 0)).toBe(true);
  });

  it('WIP: имя колонки по id и признак превышения лимита (только строго больше)', () => {
    expect(analyticsFeature.selectWipRows(rootOf(loaded))).toEqual([
      { columnId: BACKLOG, name: 'Бэклог', count: 7, wipLimit: null, isOverLimit: false },
      { columnId: PROGRESS, name: 'В работе', count: 3, wipLimit: 2, isOverLimit: true },
      { columnId: REVIEW, name: 'Ревью', count: 2, wipLimit: 2, isOverLimit: false },
    ]);
  });

  it('исполнители: по убыванию закрытого, «Без исполнителя» всегда последняя', () => {
    const rows = analyticsFeature.selectAssigneeRows(rootOf(loaded));

    expect(rows.map((row) => [row.name, row.completed])).toEqual([
      ['Максим Одинцов', 41],
      ['Алина Рубцова', 35],
      ['Без исполнителя', 9],
    ]);
  });

  it('«нет закрытых карточек» — когда за период ни одной недели с закрытием', () => {
    const empty = {
      ...loaded,
      report: {
        ...report,
        throughput: { daily: [], weekly: [{ weekStart: '2026-10-26', completed: 0 }] },
      },
    };

    expect(analyticsFeature.selectHasNoCompletedCards(rootOf(empty))).toBe(true);
    expect(analyticsFeature.selectHasNoCompletedCards(rootOf(loaded))).toBe(false);
  });
});
