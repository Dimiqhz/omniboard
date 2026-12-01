import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_ORIGIN } from './api-origin.token';
import { BROWSER_LOCATION } from './browser-location';
import { SessionService } from './session.service';

const API = 'https://api.omniboard.devstand24.ru';
const CLIENT_HREF = 'https://admin.omniboard.devstand24.ru/roles';
const REFRESH_URL = `${API}/auth/refresh`;

const user = {
  id: '0b5d2f7e-3c1a-4f55-9a52-6c2f3b6f9a10',
  email: 'anna.sokolova@example.com',
  displayName: 'Анна Соколова',
};
const firstSession = { accessToken: 'access-1', expiresInSeconds: 900, user };
const secondSession = { accessToken: 'access-2', expiresInSeconds: 900, user };

describe('SessionService: access-токен и обновление', () => {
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
  });

  async function signIn(): Promise<void> {
    const loading = service.load();
    http.expectOne(REFRESH_URL).flush(firstSession);
    await loading;
  }

  it('accessToken пуст без сессии и равен токену после входа', async () => {
    expect(service.accessToken()).toBeNull();

    await signIn();

    expect(service.accessToken()).toBe('access-1');
  });

  it('refreshAccessToken: 200 подменяет токен и возвращает новый', async () => {
    await signIn();

    const refreshing = service.refreshAccessToken();
    http.expectOne(REFRESH_URL).flush(secondSession);

    await expect(refreshing).resolves.toBe('access-2');
    expect(service.accessToken()).toBe('access-2');
    expect(assign).not.toHaveBeenCalled();
  });

  it('refreshAccessToken: одновременные вызовы делят один запрос', async () => {
    await signIn();

    const results = Promise.all([service.refreshAccessToken(), service.refreshAccessToken()]);
    http.expectOne(REFRESH_URL).flush(secondSession);

    await expect(results).resolves.toEqual(['access-2', 'access-2']);
  });

  it('refreshAccessToken: после завершения следующий вызов делает новый запрос', async () => {
    await signIn();
    const first = service.refreshAccessToken();
    http.expectOne(REFRESH_URL).flush(secondSession);
    await first;

    const second = service.refreshAccessToken();
    http.expectOne(REFRESH_URL).flush(firstSession);

    await expect(second).resolves.toBe('access-1');
  });

  it('refreshAccessToken: 401 уводит на вход API и возвращает null', async () => {
    await signIn();

    const refreshing = service.refreshAccessToken();
    http.expectOne(REFRESH_URL).flush({}, { status: 401, statusText: 'Unauthorized' });

    await expect(refreshing).resolves.toBeNull();
    expect(service.state()).toEqual({ status: 'redirecting' });
    expect(service.accessToken()).toBeNull();
    expect(assign).toHaveBeenCalledWith(
      `${API}/auth/login?redirect=${encodeURIComponent(CLIENT_HREF)}`,
    );
  });

  it('refreshAccessToken: сбой сервера возвращает null и не трогает сессию', async () => {
    await signIn();

    const refreshing = service.refreshAccessToken();
    http.expectOne(REFRESH_URL).flush({}, { status: 503, statusText: 'Unavailable' });

    await expect(refreshing).resolves.toBeNull();
    expect(service.state()).toEqual({ status: 'authenticated', session: firstSession });
    expect(assign).not.toHaveBeenCalled();
  });

  it('refreshAccessToken: ответ не по контракту возвращает null и не трогает сессию', async () => {
    await signIn();

    const refreshing = service.refreshAccessToken();
    http.expectOne(REFRESH_URL).flush({ accessToken: '' });

    await expect(refreshing).resolves.toBeNull();
    expect(service.accessToken()).toBe('access-1');
  });
});
