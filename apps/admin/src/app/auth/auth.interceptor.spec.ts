import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { API_ORIGIN } from './api-origin.token';
import { authInterceptor } from './auth.interceptor';
import { BROWSER_LOCATION } from './browser-location';
import { SessionService } from './session.service';

const API = 'https://api.omniboard.devstand24.ru';
const CLIENT_HREF = 'https://admin.omniboard.devstand24.ru/users';
const REFRESH_URL = `${API}/auth/refresh`;
const USERS_URL = `${API}/users`;
const UNAUTHORIZED = { status: 401, statusText: 'Unauthorized' };

const user = {
  id: '0b5d2f7e-3c1a-4f55-9a52-6c2f3b6f9a10',
  email: 'anna.sokolova@example.com',
  displayName: 'Анна Соколова',
};
const firstSession = { accessToken: 'access-1', expiresInSeconds: 900, user };
const secondSession = { accessToken: 'access-2', expiresInSeconds: 900, user };

describe('authInterceptor', () => {
  const assign = vi.fn<(url: string) => void>();
  let http: HttpTestingController;
  let client: HttpClient;

  async function nextRequest(url: string) {
    return vi.waitFor(() => http.expectOne(url));
  }

  beforeEach(async () => {
    assign.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: API_ORIGIN, useValue: API },
        { provide: BROWSER_LOCATION, useValue: { href: () => CLIENT_HREF, assign } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    client = TestBed.inject(HttpClient);

    const loading = TestBed.inject(SessionService).load();
    http.expectOne(REFRESH_URL).flush(firstSession);
    await loading;
  });

  afterEach(() => {
    http.verify();
  });

  it('добавляет Bearer к запросам к API', async () => {
    const response = firstValueFrom(client.get(USERS_URL));

    const request = http.expectOne(USERS_URL);
    expect(request.request.headers.get('Authorization')).toBe('Bearer access-1');
    request.flush({ ok: true });
    await expect(response).resolves.toEqual({ ok: true });
  });

  it.each([
    ['чужой origin', 'https://example.com/users'],
    ['origin с тем же началом', `${API}.evil.example/users`],
    ['адрес самой админки', '/assets/data.json'],
  ])('не отправляет токен на %s', async (_name, url) => {
    const response = firstValueFrom(client.get(url));

    const request = http.expectOne(url);
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush({});
    await response;
  });

  it('не отправляет токен на /auth/*', async () => {
    const response = firstValueFrom(client.post(`${API}/auth/logout`, null));

    const request = http.expectOne(`${API}/auth/logout`);
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush({});
    await response;
  });

  it('отправляет токен на GET /auth/me: профиль отдаётся только по access-токену', async () => {
    const response = firstValueFrom(client.get(`${API}/auth/me`));

    const request = http.expectOne(`${API}/auth/me`);
    expect(request.request.headers.get('Authorization')).toBe('Bearer access-1');
    request.flush({});
    await response;
  });

  it('401: обновляет сессию и один раз повторяет запрос с новым токеном', async () => {
    const response = firstValueFrom(client.get(USERS_URL));
    http.expectOne(USERS_URL).flush({}, UNAUTHORIZED);

    (await nextRequest(REFRESH_URL)).flush(secondSession);
    const retry = await nextRequest(USERS_URL);

    expect(retry.request.headers.get('Authorization')).toBe('Bearer access-2');
    retry.flush({ ok: true });
    await expect(response).resolves.toEqual({ ok: true });
  });

  it('повторный 401 после обновления возвращается как есть, без второго обновления', async () => {
    const response = firstValueFrom(client.get(USERS_URL));
    const failure = response.catch((error: unknown) => error);
    http.expectOne(USERS_URL).flush({}, UNAUTHORIZED);
    (await nextRequest(REFRESH_URL)).flush(secondSession);

    (await nextRequest(USERS_URL)).flush({}, UNAUTHORIZED);

    expect(await failure).toMatchObject({ status: 401 });
    http.expectNone(REFRESH_URL);
  });

  it('одновременные 401 делят одно обновление, оба запроса повторяются', async () => {
    const first = firstValueFrom(client.get(`${USERS_URL}/1`));
    const second = firstValueFrom(client.get(`${USERS_URL}/2`));
    http.expectOne(`${USERS_URL}/1`).flush({}, UNAUTHORIZED);
    http.expectOne(`${USERS_URL}/2`).flush({}, UNAUTHORIZED);

    (await nextRequest(REFRESH_URL)).flush(secondSession);
    const retryFirst = await nextRequest(`${USERS_URL}/1`);
    const retrySecond = await nextRequest(`${USERS_URL}/2`);

    expect(retryFirst.request.headers.get('Authorization')).toBe('Bearer access-2');
    expect(retrySecond.request.headers.get('Authorization')).toBe('Bearer access-2');
    retryFirst.flush({ id: 1 });
    retrySecond.flush({ id: 2 });
    await expect(Promise.all([first, second])).resolves.toEqual([{ id: 1 }, { id: 2 }]);
  });

  it('401 и обновление отклонено (401): уход на вход API, запрос не повторяется', async () => {
    const failure = firstValueFrom(client.get(USERS_URL)).catch((error: unknown) => error);
    http.expectOne(USERS_URL).flush({}, UNAUTHORIZED);

    (await nextRequest(REFRESH_URL)).flush({}, UNAUTHORIZED);

    expect(await failure).toMatchObject({ status: 401 });
    expect(assign).toHaveBeenCalledWith(
      `${API}/auth/login?redirect=${encodeURIComponent(CLIENT_HREF)}`,
    );
    http.expectNone(USERS_URL);
  });

  it('401 и сбой сервера при обновлении: исходная ошибка, перехода нет', async () => {
    const failure = firstValueFrom(client.get(USERS_URL)).catch((error: unknown) => error);
    http.expectOne(USERS_URL).flush({}, UNAUTHORIZED);

    (await nextRequest(REFRESH_URL)).flush({}, { status: 503, statusText: 'Unavailable' });

    expect(await failure).toMatchObject({ status: 401 });
    expect(assign).not.toHaveBeenCalled();
  });

  it('другие ошибки (403, 500) не запускают обновление', async () => {
    const failure = firstValueFrom(client.get(USERS_URL)).catch((error: unknown) => error);

    http.expectOne(USERS_URL).flush({}, { status: 403, statusText: 'Forbidden' });

    expect(await failure).toMatchObject({ status: 403 });
    http.expectNone(REFRESH_URL);
  });
});
