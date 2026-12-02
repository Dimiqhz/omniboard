import type { Role } from '@omniboard/contracts';
import { RolesActions } from './roles.actions';
import { initialRolesState, rolesFeature, type RolesState } from './roles.feature';

const role = (overrides: Partial<Role> = {}): Role => ({
  id: '8f0d2a14-6c3b-4e57-9a21-5b7c8d9e0f13',
  name: 'Тимлид',
  permissions: ['board:view', 'board:update'],
  memberCount: 2,
  createdAt: '2026-11-01T10:00:00.000Z',
  ...overrides,
});

const developer = role({
  id: '1d2e3f40-5a6b-4c7d-8e9f-0a1b2c3d4e5f',
  name: 'Разработчик',
  memberCount: 26,
});

const loaded = (roles: Role[]): RolesState =>
  rolesFeature.reducer(initialRolesState, RolesActions.loadSucceeded({ roles }));

describe('roles reducer', () => {
  it('opened: статус loading', () => {
    expect(rolesFeature.reducer(initialRolesState, RolesActions.opened()).status).toBe('loading');
  });

  it('loadSucceeded: сортирует по названию по-русски', () => {
    const state = loaded([role(), developer]);

    expect(state.ids).toEqual([developer.id, role().id]);
    expect(state.status).toBe('loaded');
  });

  it('loadFailed: статус failed и сообщение', () => {
    const state = rolesFeature.reducer(
      initialRolesState,
      RolesActions.loadFailed({ message: 'Сервер недоступен' }),
    );

    expect(state).toMatchObject({ status: 'failed', loadErrorMessage: 'Сервер недоступен' });
  });

  it.each([
    [
      'createRequested',
      RolesActions.createRequested({ request: { name: 'Новая', permissions: [] } }),
    ],
    [
      'updateRequested',
      RolesActions.updateRequested({ roleId: role().id, request: { name: 'Другое' } }),
    ],
    ['deleteRequested', RolesActions.deleteRequested({ roleId: role().id })],
  ])('%s: идёт сохранение, прежняя ошибка снята', (_name, action) => {
    const failed = rolesFeature.reducer(
      loaded([role()]),
      RolesActions.saveFailed({ message: 'Старая ошибка' }),
    );

    const state = rolesFeature.reducer(failed, action);

    expect(state).toMatchObject({ isSaving: true, saveErrorMessage: null });
  });

  it('createSucceeded: добавляет роль и запоминает её id', () => {
    const state = rolesFeature.reducer(loaded([]), RolesActions.createSucceeded({ role: role() }));

    expect(state.entities[role().id]).toEqual(role());
    expect(state).toMatchObject({ isSaving: false, savedRoleId: role().id });
  });

  it('updateSucceeded: заменяет роль', () => {
    const state = rolesFeature.reducer(
      loaded([role()]),
      RolesActions.updateSucceeded({ role: role({ name: 'Старший тимлид' }) }),
    );

    expect(state.entities[role().id]?.name).toBe('Старший тимлид');
    expect(state.ids).toHaveLength(1);
  });

  it('deleteSucceeded: убирает роль', () => {
    const state = rolesFeature.reducer(
      loaded([role(), developer]),
      RolesActions.deleteSucceeded({ roleId: role().id }),
    );

    expect(state.ids).toEqual([developer.id]);
    expect(state.isSaving).toBe(false);
  });

  it('saveFailed: снимает блокировку и показывает ошибку; saveErrorDismissed её убирает', () => {
    const saving = rolesFeature.reducer(
      loaded([role()]),
      RolesActions.deleteRequested({ roleId: role().id }),
    );

    const failed = rolesFeature.reducer(
      saving,
      RolesActions.saveFailed({ message: 'Роль занята' }),
    );
    const dismissed = rolesFeature.reducer(failed, RolesActions.saveErrorDismissed());

    expect(failed).toMatchObject({ isSaving: false, saveErrorMessage: 'Роль занята' });
    expect(failed.ids).toEqual([role().id]);
    expect(dismissed.saveErrorMessage).toBeNull();
  });
});

describe('roles selectors', () => {
  it('selectAll и selectEntities отдают роли из состояния', () => {
    const root = { roles: loaded([role(), developer]) };

    expect(rolesFeature.selectAll(root).map((item) => item.name)).toEqual([
      'Разработчик',
      'Тимлид',
    ]);
    expect(rolesFeature.selectEntities(root)[role().id]?.memberCount).toBe(2);
    expect(rolesFeature.selectTotal(root)).toBe(2);
  });
});
