import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideEffects } from '@ngrx/effects';
import { provideMockActions } from '@ngrx/effects/testing';
import { Store, provideStore, provideState, type Action } from '@ngrx/store';
import { provideMockStore } from '@ngrx/store/testing';
import type { Member } from '@omniboard/contracts';
import { Subject } from 'rxjs';
import { API_ORIGIN } from '../auth/api-origin.token';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import { MembersActions } from './members.actions';
import { MembersEffects } from './members.effects';
import { initialMembersState, membersFeature } from './members.feature';

const API = 'https://api.omniboard.devstand24.ru';
const ORGANIZATION_ID = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';
const MEMBERS_URL = `${API}/organizations/${ORGANIZATION_ID}/members`;

const member = (overrides: Partial<Member> = {}): Member => ({
  userId: '0b5d2f7e-3c1a-4f55-9a52-6c2f3b6f9a10',
  email: 'anna.sokolova@example.com',
  displayName: 'Анна Соколова',
  role: 'member',
  customRole: null,
  joinedAt: '2026-11-01T10:00:00.000Z',
  ...overrides,
});

const pageBody = (items: Member[], total = items.length) => ({ items, total, page: 1, limit: 25 });

const errorBody = (code: string) => ({ error: { code, message: 'internal text' } });

describe('MembersEffects', () => {
  describe('запросы с замоканным потоком действий', () => {
    let actions$: Subject<Action>;
    let effects: MembersEffects;
    let http: HttpTestingController;

    beforeEach(() => {
      actions$ = new Subject<Action>();
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          provideMockActions(() => actions$),
          provideMockStore({ initialState: { members: initialMembersState } }),
          { provide: API_ORIGIN, useValue: API },
          MembersEffects,
        ],
      });
      TestBed.inject(CurrentOrganization).select(ORGANIZATION_ID);
      effects = TestBed.inject(MembersEffects);
      http = TestBed.inject(HttpTestingController);
    });

    afterEach(() => {
      http.verify();
    });

    it('load$: opened запрашивает страницу с параметрами из состояния', () => {
      const results: Action[] = [];
      effects.load$.subscribe((action) => results.push(action));

      actions$.next(MembersActions.opened());
      const request = http.expectOne((candidate) => candidate.url === MEMBERS_URL);
      expect(request.request.method).toBe('GET');
      expect(request.request.params.get('page')).toBe('1');
      expect(request.request.params.get('limit')).toBe('25');
      expect(request.request.params.get('sort')).toBe('name');
      expect(request.request.params.get('order')).toBe('asc');
      expect(request.request.params.has('role')).toBe(false);
      request.flush(pageBody([member()]));

      expect(results).toEqual([MembersActions.loadSucceeded({ page: pageBody([member()]) })]);
    });

    it('load$: новый запрос отменяет предыдущий (switchMap), ответ старого не доходит', () => {
      const results: Action[] = [];
      effects.load$.subscribe((action) => results.push(action));

      actions$.next(MembersActions.opened());
      const first = http.expectOne((candidate) => candidate.url === MEMBERS_URL);
      actions$.next(MembersActions.queryChanged({ patch: { q: 'анна' } }));
      const open = http.match((candidate) => candidate.url === MEMBERS_URL);

      expect(first.cancelled).toBe(true);
      expect(open).toHaveLength(1);
      open[0]?.flush(pageBody([member()]));
      expect(results).toHaveLength(1);
    });

    it('load$: ответ не по контракту — loadFailed, поток жив', () => {
      const results: Action[] = [];
      effects.load$.subscribe((action) => results.push(action));

      actions$.next(MembersActions.opened());
      http.expectOne((candidate) => candidate.url === MEMBERS_URL).flush({ items: 'нет' });
      actions$.next(MembersActions.opened());
      http.expectOne((candidate) => candidate.url === MEMBERS_URL).flush(pageBody([member()]));

      expect(results.map((action) => action.type)).toEqual([
        MembersActions.loadFailed.type,
        MembersActions.loadSucceeded.type,
      ]);
    });

    it('load$: 403 превращается в сообщение по-русски', () => {
      const results: Action[] = [];
      effects.load$.subscribe((action) => results.push(action));

      actions$.next(MembersActions.opened());
      http
        .expectOne((candidate) => candidate.url === MEMBERS_URL)
        .flush(errorBody('FORBIDDEN'), { status: 403, statusText: 'Forbidden' });

      expect(results).toEqual([
        MembersActions.loadFailed({ message: 'Недостаточно прав для этого действия' }),
      ]);
    });

    it('loadOwnerCount$: берёт total страницы владельцев из одной записи', () => {
      const results: Action[] = [];
      effects.loadOwnerCount$.subscribe((action) => results.push(action));

      actions$.next(MembersActions.opened());
      const request = http.expectOne((candidate) => candidate.url === MEMBERS_URL);
      expect(request.request.params.get('role')).toBe('owner');
      expect(request.request.params.get('limit')).toBe('1');
      request.flush(pageBody([member({ role: 'owner' })], 2));

      expect(results).toEqual([MembersActions.ownerCountLoaded({ count: 2 })]);
    });

    it('loadOwnerCount$: сбой не ломает экран — число остаётся неизвестным', () => {
      const results: Action[] = [];
      effects.loadOwnerCount$.subscribe((action) => results.push(action));

      actions$.next(MembersActions.opened());
      http
        .expectOne((candidate) => candidate.url === MEMBERS_URL)
        .flush({}, { status: 500, statusText: 'Error' });

      expect(results).toEqual([MembersActions.ownerCountLoaded({ count: null })]);
    });

    it('changeRole$: PATCH с телом смены и Member из ответа', () => {
      const results: Action[] = [];
      effects.changeRole$.subscribe((action) => results.push(action));
      const updated = member({ role: 'admin' });

      actions$.next(
        MembersActions.roleChangeRequested({
          userId: member().userId,
          change: { role: 'admin' },
          optimistic: { role: 'admin', customRole: null },
        }),
      );
      const request = http.expectOne(`${MEMBERS_URL}/${member().userId}`);
      expect(request.request.method).toBe('PATCH');
      expect(request.request.body).toEqual({ role: 'admin' });
      request.flush(updated);

      expect(results).toEqual([MembersActions.roleChangeSucceeded({ member: updated })]);
    });

    it.each([
      ['LAST_OWNER_REQUIRED', 'В организации должен остаться хотя бы один владелец'],
      [
        'PLAN_LIMIT_EXCEEDED',
        'Достигнут лимит мест тарифа. Перейдите на тариф побольше в разделе «Биллинг»',
      ],
    ])('changeRole$: 409 %s показывается по-русски', (code, message) => {
      const results: Action[] = [];
      effects.changeRole$.subscribe((action) => results.push(action));

      actions$.next(
        MembersActions.roleChangeRequested({
          userId: member().userId,
          change: { role: 'admin' },
          optimistic: { role: 'admin', customRole: null },
        }),
      );
      http
        .expectOne(`${MEMBERS_URL}/${member().userId}`)
        .flush(errorBody(code), { status: 409, statusText: 'Conflict' });

      expect(results).toEqual([
        MembersActions.roleChangeFailed({ userId: member().userId, message }),
      ]);
    });
  });

  describe('вместе с хранилищем', () => {
    it('ошибка сервера откатывает оптимистичную смену роли', () => {
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: API_ORIGIN, useValue: API },
          provideStore(),
          provideState(membersFeature),
          provideEffects(MembersEffects),
        ],
      });
      TestBed.inject(CurrentOrganization).select(ORGANIZATION_ID);
      const store = TestBed.inject(Store);
      const http = TestBed.inject(HttpTestingController);
      store.dispatch(
        MembersActions.loadSucceeded({
          page: { items: [member()], total: 1, page: 1, limit: 25 },
        }),
      );
      const roleOf = () =>
        store.selectSignal(membersFeature.selectEntities)()[member().userId]?.role;

      store.dispatch(
        MembersActions.roleChangeRequested({
          userId: member().userId,
          change: { role: 'viewer' },
          optimistic: { role: 'viewer', customRole: null },
        }),
      );
      expect(roleOf()).toBe('viewer');
      http
        .expectOne(`${MEMBERS_URL}/${member().userId}`)
        .flush(errorBody('LAST_OWNER_REQUIRED'), { status: 409, statusText: 'Conflict' });

      expect(roleOf()).toBe('member');
      expect(store.selectSignal(membersFeature.selectRoleChangeError)()).toBe(
        'В организации должен остаться хотя бы один владелец',
      );
      http.verify();
    });
  });
});
