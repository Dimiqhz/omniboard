import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import type { Action } from '@ngrx/store';
import type { Role } from '@omniboard/contracts';
import { Subject } from 'rxjs';
import { API_ORIGIN } from '../auth/api-origin.token';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import { RolesActions } from './roles.actions';
import { RolesEffects } from './roles.effects';

const API = 'https://api.omniboard.devstand24.ru';
const ORGANIZATION_ID = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';
const ROLES_URL = `${API}/organizations/${ORGANIZATION_ID}/roles`;

const role: Role = {
  id: '8f0d2a14-6c3b-4e57-9a21-5b7c8d9e0f13',
  name: 'Тимлид',
  permissions: ['board:view', 'board:update'],
  memberCount: 2,
  createdAt: '2026-11-01T10:00:00.000Z',
};

const errorBody = (code: string) => ({ error: { code, message: 'internal text' } });

describe('RolesEffects', () => {
  let actions$: Subject<Action>;
  let effects: RolesEffects;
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
        RolesEffects,
      ],
    });
    TestBed.inject(CurrentOrganization).select(ORGANIZATION_ID);
    effects = TestBed.inject(RolesEffects);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('load$: GET roles → loadSucceeded', () => {
    effects.load$.subscribe((action) => results.push(action));

    actions$.next(RolesActions.opened());
    http.expectOne(ROLES_URL).flush({ items: [role] });

    expect(results).toEqual([RolesActions.loadSucceeded({ roles: [role] })]);
  });

  it('load$: 500 → loadFailed с текстом по-русски', () => {
    effects.load$.subscribe((action) => results.push(action));

    actions$.next(RolesActions.opened());
    http.expectOne(ROLES_URL).flush({}, { status: 500, statusText: 'Error' });

    expect(results).toEqual([
      RolesActions.loadFailed({ message: 'Сервер недоступен. Повторите попытку позже' }),
    ]);
  });

  it('create$: POST с названием и правами → createSucceeded', () => {
    effects.create$.subscribe((action) => results.push(action));
    const request = { name: 'Тимлид', permissions: role.permissions };

    actions$.next(RolesActions.createRequested({ request }));
    const call = http.expectOne(ROLES_URL);
    expect(call.request.method).toBe('POST');
    expect(call.request.body).toEqual(request);
    call.flush(role);

    expect(results).toEqual([RolesActions.createSucceeded({ role })]);
  });

  it.each([
    ['ROLE_NAME_TAKEN', 409, 'Роль с таким названием уже есть'],
    [
      'PERMISSION_DEPENDENCY',
      400,
      'Изменение, создание и удаление требуют просмотра того же раздела',
    ],
  ])('create$: %s → saveFailed', (code, status, message) => {
    effects.create$.subscribe((action) => results.push(action));

    actions$.next(
      RolesActions.createRequested({ request: { name: 'Тимлид', permissions: ['board:update'] } }),
    );
    http.expectOne(ROLES_URL).flush(errorBody(code), { status, statusText: 'Error' });

    expect(results).toEqual([RolesActions.saveFailed({ message })]);
  });

  it('create$: повторное действие, пока запрос идёт, игнорируется (exhaustMap)', () => {
    effects.create$.subscribe((action) => results.push(action));
    const request = { name: 'Тимлид', permissions: role.permissions };

    actions$.next(RolesActions.createRequested({ request }));
    actions$.next(RolesActions.createRequested({ request }));

    http.expectOne(ROLES_URL).flush(role);
    expect(results).toHaveLength(1);
  });

  it('update$: PATCH по id роли → updateSucceeded', () => {
    effects.update$.subscribe((action) => results.push(action));
    const updated = { ...role, name: 'Старший тимлид' };

    actions$.next(
      RolesActions.updateRequested({ roleId: role.id, request: { name: 'Старший тимлид' } }),
    );
    const call = http.expectOne(`${ROLES_URL}/${role.id}`);
    expect(call.request.method).toBe('PATCH');
    call.flush(updated);

    expect(results).toEqual([RolesActions.updateSucceeded({ role: updated })]);
  });

  it('delete$: DELETE → deleteSucceeded; ROLE_IN_USE → saveFailed', () => {
    effects.delete$.subscribe((action) => results.push(action));

    actions$.next(RolesActions.deleteRequested({ roleId: role.id }));
    http
      .expectOne(`${ROLES_URL}/${role.id}`)
      .flush(null, { status: 204, statusText: 'No Content' });
    actions$.next(RolesActions.deleteRequested({ roleId: role.id }));
    http
      .expectOne(`${ROLES_URL}/${role.id}`)
      .flush(errorBody('ROLE_IN_USE'), { status: 409, statusText: 'Conflict' });

    expect(results).toEqual([
      RolesActions.deleteSucceeded({ roleId: role.id }),
      RolesActions.saveFailed({ message: 'Роль назначена участникам: сначала смените им роль' }),
    ]);
  });
});
