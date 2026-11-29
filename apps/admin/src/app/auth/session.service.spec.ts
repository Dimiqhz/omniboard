import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_ORIGIN } from './api-origin.token';
import { BROWSER_LOCATION } from './browser-location';
import { SESSION_REQUEST_TIMEOUT_MS, SessionService } from './session.service';

const API = 'https://api.omniboard.devstand24.ru';
const CLIENT_HREF = 'https://admin.omniboard.devstand24.ru/users?page=2';

const session = {
  accessToken: 'access-token-value',
  expiresInSeconds: 900,
  user: {
    id: '0b5d2f7e-3c1a-4f55-9a52-6c2f3b6f9a10',
    email: 'anna.sokolova@example.com',
    displayName: 'Анна Соколова',
  },
};

describe('SessionService', () => {
  const assign = vi.fn<(url: string) => void>();
  let http: HttpTestingController;
  let service: SessionService;

  beforeEach(() => {
    assign.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_ORIGIN, useValue: API },
        { provide: BROWSER_LOCATION, useValue: { href: () => CLIENT_HREF, assign } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(SessionService);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  it('начинает с состояния loading', () => {
    expect(service.state()).toEqual({ status: 'loading' });
  });

  it('200: POST /auth/refresh с cookie, сессия разобрана схемой, перехода нет', async () => {
    const loading = service.load();

    const request = http.expectOne(`${API}/auth/refresh`);
    expect(request.request.method).toBe('POST');
    expect(request.request.withCredentials).toBe(true);
    request.flush(session);
    await loading;

    expect(service.state()).toEqual({ status: 'authenticated', session });
    expect(assign).not.toHaveBeenCalled();
  });

  it('не сохраняет access-токен в localStorage и sessionStorage', async () => {
    const loading = service.load();
    http.expectOne(`${API}/auth/refresh`).flush(session);
    await loading;

    expect(window.localStorage).toHaveLength(0);
    expect(window.sessionStorage).toHaveLength(0);
  });

  it('401: переходит на страницу входа API с redirect на текущий адрес', async () => {
    const loading = service.load();
    http
      .expectOne(`${API}/auth/refresh`)
      .flush({ code: 'invalid_session' }, { status: 401, statusText: 'Unauthorized' });
    await loading;

    expect(service.state()).toEqual({ status: 'redirecting' });
    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith(
      `${API}/auth/login?redirect=${encodeURIComponent(CLIENT_HREF)}`,
    );
  });

  it.each([403, 429, 500, 503])('статус %i: failed, на вход не уходит', async (status) => {
    const loading = service.load();
    http.expectOne(`${API}/auth/refresh`).flush({}, { status, statusText: 'Error' });
    await loading;

    expect(service.state()).toEqual({ status: 'failed' });
    expect(assign).not.toHaveBeenCalled();
  });

  it('сетевая ошибка: failed, на вход не уходит', async () => {
    const loading = service.load();
    http.expectOne(`${API}/auth/refresh`).error(new ProgressEvent('error'));
    await loading;

    expect(service.state()).toEqual({ status: 'failed' });
    expect(assign).not.toHaveBeenCalled();
  });

  it.each([
    ['пустой accessToken', { ...session, accessToken: '' }],
    ['лишнее поле refreshToken', { ...session, refreshToken: 'x' }],
    ['нет пользователя', { accessToken: 'a', expiresInSeconds: 900 }],
  ])('200 не по контракту (%s): failed', async (_name, body) => {
    const loading = service.load();
    http.expectOne(`${API}/auth/refresh`).flush(body);
    await loading;

    expect(service.state()).toEqual({ status: 'failed' });
    expect(assign).not.toHaveBeenCalled();
  });

  it('нет ответа дольше таймаута: запрос отменён, состояние failed', async () => {
    vi.useFakeTimers();
    const loading = service.load();
    const request = http.expectOne(`${API}/auth/refresh`);

    await vi.advanceTimersByTimeAsync(SESSION_REQUEST_TIMEOUT_MS);
    await loading;

    expect(request.cancelled).toBe(true);
    expect(service.state()).toEqual({ status: 'failed' });
  });

  it('повторный load после сбоя снова запрашивает сессию', async () => {
    const first = service.load();
    http.expectOne(`${API}/auth/refresh`).flush({}, { status: 503, statusText: 'Unavailable' });
    await first;
    expect(service.state()).toEqual({ status: 'failed' });

    const second = service.load();
    expect(service.state()).toEqual({ status: 'loading' });
    http.expectOne(`${API}/auth/refresh`).flush(session);
    await second;

    expect(service.state()).toEqual({ status: 'authenticated', session });
  });
});
