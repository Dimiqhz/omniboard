import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import type { Action } from '@ngrx/store';
import type { ProjectSummary } from '@omniboard/contracts';
import { Subject } from 'rxjs';
import { API_ORIGIN } from '../auth/api-origin.token';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import { ProjectsActions } from './projects.actions';
import { ProjectsEffects } from './projects.effects';

const API = 'https://api.omniboard.devstand24.ru';
const ORGANIZATION_ID = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';
const OTHER_ORGANIZATION_ID = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const URL = `${API}/projects`;

const project: ProjectSummary = {
  id: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f',
  organizationId: ORGANIZATION_ID,
  key: 'PLAT',
  name: 'Платформа',
  boards: [{ id: '7c3d2e41-5f60-4a97-8b18-2e9d0a4c6f35', name: 'Основная' }],
};
const foreign: ProjectSummary = {
  ...project,
  id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
  organizationId: OTHER_ORGANIZATION_ID,
};

describe('ProjectsEffects', () => {
  let actions$: Subject<Action>;
  let effects: ProjectsEffects;
  let http: HttpTestingController;
  let results: Action[];

  beforeEach(() => {
    actions$ = new Subject<Action>();
    results = [];
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideMockActions(() => actions$),
        { provide: API_ORIGIN, useValue: API },
        ProjectsEffects,
      ],
    });
    TestBed.inject(CurrentOrganization).select(ORGANIZATION_ID);
    effects = TestBed.inject(ProjectsEffects);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('load$: GET /projects → проекты только текущей организации', () => {
    effects.load$.subscribe((action) => results.push(action));

    actions$.next(ProjectsActions.opened());
    http.expectOne(URL).flush({ items: [project, foreign] });

    expect(results).toEqual([ProjectsActions.loadSucceeded({ projects: [project] })]);
  });

  it('load$: ошибка сервера 500 → loadFailed с понятным текстом', () => {
    effects.load$.subscribe((action) => results.push(action));

    actions$.next(ProjectsActions.opened());
    http.expectOne(URL).flush({}, { status: 500, statusText: 'Server Error' });

    expect(results).toEqual([
      ProjectsActions.loadFailed({ message: 'Сервер недоступен. Повторите попытку позже' }),
    ]);
  });

  it('load$: ответ не по контракту → loadFailed', () => {
    effects.load$.subscribe((action) => results.push(action));

    actions$.next(ProjectsActions.opened());
    http.expectOne(URL).flush({ items: [{ id: 'x' }] });

    expect(results).toHaveLength(1);
    expect(results[0]?.type).toBe(ProjectsActions.loadFailed.type);
  });

  it('create$: POST с названием, ключом и организацией → createSucceeded', () => {
    effects.create$.subscribe((action) => results.push(action));

    actions$.next(ProjectsActions.createRequested({ name: 'Платформа', key: 'PLAT' }));
    const call = http.expectOne(URL);
    expect(call.request.method).toBe('POST');
    expect(call.request.body).toEqual({
      name: 'Платформа',
      key: 'PLAT',
      organizationId: ORGANIZATION_ID,
    });
    call.flush(project, { status: 201, statusText: 'Created' });

    expect(results).toEqual([ProjectsActions.createSucceeded({ project })]);
  });

  it('create$: 409 PROJECT_KEY_TAKEN → createFailed «Проект с таким ключом уже есть»', () => {
    effects.create$.subscribe((action) => results.push(action));

    actions$.next(ProjectsActions.createRequested({ name: 'Другое', key: 'PLAT' }));
    http
      .expectOne(URL)
      .flush(
        { error: { code: 'PROJECT_KEY_TAKEN', message: 'Проект с таким ключом уже есть' } },
        { status: 409, statusText: 'Conflict' },
      );

    expect(results).toEqual([
      ProjectsActions.createFailed({ message: 'Проект с таким ключом уже есть' }),
    ]);
  });

  it('create$: 403 → createFailed «Недостаточно прав»', () => {
    effects.create$.subscribe((action) => results.push(action));

    actions$.next(ProjectsActions.createRequested({ name: 'Платформа', key: 'PLAT' }));
    http.expectOne(URL).flush({}, { status: 403, statusText: 'Forbidden' });

    expect(results).toEqual([
      ProjectsActions.createFailed({ message: 'Недостаточно прав для этого действия' }),
    ]);
  });

  it('create$: пока запрос идёт, второй отправки нет', () => {
    effects.create$.subscribe((action) => results.push(action));

    actions$.next(ProjectsActions.createRequested({ name: 'Платформа', key: 'PLAT' }));
    actions$.next(ProjectsActions.createRequested({ name: 'Платформа', key: 'PLAT' }));

    http.expectOne(URL).flush(project, { status: 201, statusText: 'Created' });
    expect(results).toHaveLength(1);
  });
});
