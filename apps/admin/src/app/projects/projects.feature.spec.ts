import type { ProjectSummary } from '@omniboard/contracts';
import { ProjectsActions } from './projects.actions';
import { initialProjectsState, projectsFeature, type ProjectsState } from './projects.feature';

const ORGANIZATION_ID = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';

function project(id: string, name: string, key: string): ProjectSummary {
  return {
    id,
    organizationId: ORGANIZATION_ID,
    key,
    name,
    boards: [{ id: `${id}-board`, name: 'Основная' }],
  };
}

const platform = project('p1', 'Платформа', 'PLAT');
const mobile = project('p2', 'Мобильное приложение', 'MOB');
const reducer = projectsFeature.reducer;

describe('projectsFeature', () => {
  it('opened: сбрасывает состояние и начинает загрузку', () => {
    const dirty: ProjectsState = { ...initialProjectsState, createError: 'x', created: platform };

    expect(reducer(dirty, ProjectsActions.opened())).toEqual({
      ...initialProjectsState,
      status: 'loading',
    });
  });

  it('loadSucceeded: проекты по названию, статус loaded', () => {
    const state = reducer(
      { ...initialProjectsState, status: 'loading' },
      ProjectsActions.loadSucceeded({ projects: [platform, mobile] }),
    );

    expect(state.projects.map((item) => item.key)).toEqual(['MOB', 'PLAT']);
    expect(state.status).toBe('loaded');
  });

  it('loadFailed: сообщение и статус failed', () => {
    const state = reducer(initialProjectsState, ProjectsActions.loadFailed({ message: 'Сбой' }));

    expect(state).toMatchObject({ status: 'failed', loadError: 'Сбой' });
  });

  it('createRequested: идёт создание, прошлые ошибка и результат сброшены', () => {
    const state = reducer(
      { ...initialProjectsState, createError: 'Старая', created: platform },
      ProjectsActions.createRequested({ name: 'Платформа', key: 'PLAT' }),
    );

    expect(state).toMatchObject({ isCreating: true, createError: null, created: null });
  });

  it('createSucceeded: проект в списке по названию и в created', () => {
    const state = reducer(
      { ...initialProjectsState, status: 'loaded', projects: [mobile], isCreating: true },
      ProjectsActions.createSucceeded({ project: platform }),
    );

    expect(state.projects.map((item) => item.key)).toEqual(['MOB', 'PLAT']);
    expect(state).toMatchObject({ isCreating: false, created: platform });
  });

  it('createFailed: сообщение, создание закончено, список прежний', () => {
    const state = reducer(
      { ...initialProjectsState, projects: [mobile], isCreating: true },
      ProjectsActions.createFailed({ message: 'Проект с таким ключом уже есть' }),
    );

    expect(state).toMatchObject({
      isCreating: false,
      createError: 'Проект с таким ключом уже есть',
    });
    expect(state.projects).toEqual([mobile]);
  });

  it('createDismissed: убирает результат создания', () => {
    const state = reducer(
      { ...initialProjectsState, created: platform },
      ProjectsActions.createDismissed(),
    );

    expect(state.created).toBeNull();
  });
});
