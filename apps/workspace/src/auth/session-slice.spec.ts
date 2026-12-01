import { SESSION, createFakeApi, createTestEnvironment, jsonResponse } from '../test/auth-fixtures';
import { createAppStore } from '../store/store';
import {
  bootstrapSession,
  selectAccessToken,
  sessionExpired,
  sessionRefreshed,
} from './session-slice';

function createStore(...refreshResponses: (() => Response)[]) {
  const fake = createFakeApi({ '/auth/refresh': refreshResponses });
  const { environment, redirect } = createTestEnvironment(fake.fetchFn);
  return { store: createAppStore(environment), redirect, ...fake };
}

describe('session slice', () => {
  it('начинает без сессии и без токена', () => {
    const { store } = createStore();

    expect(store.getState().session).toEqual({ status: 'idle' });
    expect(selectAccessToken(store.getState())).toBeNull();
  });

  it('bootstrap кладёт access-токен и пользователя в состояние', async () => {
    const { store, redirect } = createStore(() => jsonResponse(200, SESSION));

    await store.dispatch(bootstrapSession());

    expect(store.getState().session).toEqual({
      status: 'authenticated',
      accessToken: SESSION.accessToken,
      user: SESSION.user,
    });
    expect(selectAccessToken(store.getState())).toBe(SESSION.accessToken);
    expect(redirect).not.toHaveBeenCalled();
  });

  it('при 401 уходит на вход API и не держит токен', async () => {
    const { store, redirect } = createStore(() => jsonResponse(401, {}));

    await store.dispatch(bootstrapSession());

    expect(store.getState().session).toEqual({ status: 'redirecting' });
    expect(redirect).toHaveBeenCalledTimes(1);
  });

  it('второй dispatch во время загрузки ничего не делает: один запрос и один переход', async () => {
    const { store, redirect, fetchFn } = createStore(() => jsonResponse(401, {}));

    await Promise.all([store.dispatch(bootstrapSession()), store.dispatch(bootstrapSession())]);

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(redirect).toHaveBeenCalledTimes(1);
  });

  it('при сбое сервера переходит в failed без перехода на вход, повтор допустим', async () => {
    const { store, redirect } = createStore(
      () => jsonResponse(503, {}),
      () => jsonResponse(200, SESSION),
    );

    await store.dispatch(bootstrapSession());
    expect(store.getState().session).toEqual({ status: 'failed' });
    expect(redirect).not.toHaveBeenCalled();

    await store.dispatch(bootstrapSession());
    expect(store.getState().session.status).toBe('authenticated');
  });

  it('sessionRefreshed заменяет токен, sessionExpired сбрасывает его', () => {
    const { store } = createStore();

    store.dispatch(sessionRefreshed({ ...SESSION, accessToken: 'second-token' }));
    expect(selectAccessToken(store.getState())).toBe('second-token');

    store.dispatch(sessionExpired());
    expect(selectAccessToken(store.getState())).toBeNull();
  });

  it('не пишет токен в localStorage и sessionStorage', async () => {
    const { store } = createStore(() => jsonResponse(200, SESSION));

    await store.dispatch(bootstrapSession());

    expect(window.localStorage).toHaveLength(0);
    expect(window.sessionStorage).toHaveLength(0);
  });
});
