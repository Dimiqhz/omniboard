import type { Member, MemberPage } from '@omniboard/contracts';
import { MembersActions } from './members.actions';
import { initialMembersState, membersFeature, type MembersState } from './members.feature';

const member = (overrides: Partial<Member> = {}): Member => ({
  userId: '0b5d2f7e-3c1a-4f55-9a52-6c2f3b6f9a10',
  email: 'anna.sokolova@example.com',
  displayName: 'Анна Соколова',
  role: 'member',
  customRole: null,
  joinedAt: '2026-11-01T10:00:00.000Z',
  ...overrides,
});

const second = member({
  userId: '7c1d9a52-2b3e-4d6f-8a10-1e2f3a4b5c6d',
  email: 'maksim.odintsov@example.com',
  displayName: 'Максим Одинцов',
  role: 'admin',
});

const page = (items: Member[], total = items.length): MemberPage => ({
  items,
  total,
  page: 1,
  limit: 25,
});

const loaded = (items: Member[]): MembersState =>
  membersFeature.reducer(initialMembersState, MembersActions.loadSucceeded({ page: page(items) }));

describe('members reducer', () => {
  it('opened: статус loading', () => {
    const state = membersFeature.reducer(initialMembersState, MembersActions.opened());

    expect(state.status).toBe('loading');
  });

  it('queryChanged: фильтр или сортировка возвращают на первую страницу', () => {
    const onPageThree = {
      ...initialMembersState,
      query: { ...initialMembersState.query, page: 3 },
    };

    const state = membersFeature.reducer(
      onPageThree,
      MembersActions.queryChanged({ patch: { role: 'admin' } }),
    );

    expect(state.query).toMatchObject({ page: 1, role: 'admin' });
    expect(state.status).toBe('loading');
  });

  it('queryChanged: смена страницы и размера не сбрасывает страницу', () => {
    const state = membersFeature.reducer(
      initialMembersState,
      MembersActions.queryChanged({ patch: { page: 4, limit: 50 } }),
    );

    expect(state.query).toMatchObject({ page: 4, limit: 50 });
  });

  it('queryChanged: q: undefined снимает поиск', () => {
    const withSearch = membersFeature.reducer(
      initialMembersState,
      MembersActions.queryChanged({ patch: { q: 'анна' } }),
    );

    const cleared = membersFeature.reducer(
      withSearch,
      MembersActions.queryChanged({ patch: { q: undefined } }),
    );

    expect(cleared.query.q).toBeUndefined();
  });

  it('loadSucceeded: заменяет записи, сохраняет порядок сервера и число подходящих', () => {
    const state = membersFeature.reducer(
      initialMembersState,
      MembersActions.loadSucceeded({ page: page([second, member()], 38) }),
    );

    expect(state.ids).toEqual([second.userId, member().userId]);
    expect(state.matchingCount).toBe(38);
    expect(state.status).toBe('loaded');
  });

  it('loadFailed: статус failed и сообщение', () => {
    const state = membersFeature.reducer(
      initialMembersState,
      MembersActions.loadFailed({ message: 'Сервер недоступен' }),
    );

    expect(state).toMatchObject({ status: 'failed', errorMessage: 'Сервер недоступен' });
  });

  it('ownerCountLoaded: запоминает число владельцев, null — «неизвестно»', () => {
    const known = membersFeature.reducer(
      initialMembersState,
      MembersActions.ownerCountLoaded({ count: 1 }),
    );
    const unknown = membersFeature.reducer(known, MembersActions.ownerCountLoaded({ count: null }));

    expect(known.ownerCount).toBe(1);
    expect(unknown.ownerCount).toBeNull();
  });

  it('roleChangeRequested: сразу показывает новую роль и помнит прежнюю для отката', () => {
    const state = membersFeature.reducer(
      loaded([member()]),
      MembersActions.roleChangeRequested({
        userId: member().userId,
        change: { role: 'viewer' },
        optimistic: { role: 'viewer', customRole: null },
      }),
    );

    expect(state.entities[member().userId]?.role).toBe('viewer');
    expect(state.rollback[member().userId]?.role).toBe('member');
  });

  it('roleChangeRequested: неизвестный участник — состояние не меняется', () => {
    const before = loaded([member()]);

    const state = membersFeature.reducer(
      before,
      MembersActions.roleChangeRequested({
        userId: second.userId,
        change: { role: 'viewer' },
        optimistic: { role: 'viewer', customRole: null },
      }),
    );

    expect(state).toBe(before);
  });

  it('roleChangeSucceeded: принимает ответ сервера и забывает откат', () => {
    const requested = membersFeature.reducer(
      loaded([member()]),
      MembersActions.roleChangeRequested({
        userId: member().userId,
        change: { role: 'admin' },
        optimistic: { role: 'admin', customRole: null },
      }),
    );

    const state = membersFeature.reducer(
      requested,
      MembersActions.roleChangeSucceeded({ member: member({ role: 'admin' }) }),
    );

    expect(state.entities[member().userId]?.role).toBe('admin');
    expect(state.rollback).toEqual({});
  });

  it('roleChangeFailed: возвращает прежнюю роль и показывает сообщение', () => {
    const requested = membersFeature.reducer(
      loaded([member()]),
      MembersActions.roleChangeRequested({
        userId: member().userId,
        change: { role: 'viewer' },
        optimistic: { role: 'viewer', customRole: null },
      }),
    );

    const state = membersFeature.reducer(
      requested,
      MembersActions.roleChangeFailed({ userId: member().userId, message: 'Нет прав' }),
    );

    expect(state.entities[member().userId]?.role).toBe('member');
    expect(state.rollback).toEqual({});
    expect(state.roleChangeError).toBe('Нет прав');
  });

  it('roleChangeErrorDismissed: убирает сообщение', () => {
    const failed = membersFeature.reducer(
      initialMembersState,
      MembersActions.roleChangeFailed({ userId: member().userId, message: 'Нет прав' }),
    );

    const state = membersFeature.reducer(failed, MembersActions.roleChangeErrorDismissed());

    expect(state.roleChangeError).toBeNull();
  });
});

describe('members selectors', () => {
  const root = (state: MembersState) => ({ members: state });

  it('selectAll отдаёт участников в порядке сервера', () => {
    const state = loaded([second, member()]);

    expect(membersFeature.selectAll(root(state)).map((item) => item.userId)).toEqual([
      second.userId,
      member().userId,
    ]);
  });

  it('selectIsEmpty: пусто только после успешной загрузки', () => {
    expect(membersFeature.selectIsEmpty(root(initialMembersState))).toBe(false);
    expect(membersFeature.selectIsEmpty(root(loaded([])))).toBe(true);
    expect(membersFeature.selectIsEmpty(root(loaded([member()])))).toBe(false);
  });

  it('selectPageCount: округляет вверх и не бывает меньше единицы', () => {
    const many = membersFeature.reducer(
      initialMembersState,
      MembersActions.loadSucceeded({ page: page([member()], 51) }),
    );

    expect(membersFeature.selectPageCount(root(many))).toBe(3);
    expect(membersFeature.selectPageCount(root(initialMembersState))).toBe(1);
  });

  it('selectMatchingCount: число подходящих на сервере, а не на странице', () => {
    const state = membersFeature.reducer(
      initialMembersState,
      MembersActions.loadSucceeded({ page: page([member()], 38) }),
    );

    expect(membersFeature.selectMatchingCount(root(state))).toBe(38);
    expect(membersFeature.selectTotal(root(state))).toBe(1);
  });
});
