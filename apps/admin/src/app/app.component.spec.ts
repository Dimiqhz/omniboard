import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AppComponent } from './app.component';
import { appConfig } from './app.config';
import { API_ORIGIN } from './auth/api-origin.token';
import { BROWSER_LOCATION } from './auth/browser-location';
import { ORGANIZATION_CHOICE_STORAGE } from './core/organization/organization-choice-storage';

const LAZY_ROUTE_LOAD_TIMEOUT_MS = 30_000;
const API = 'https://api.omniboard.devstand24.ru';
const CLIENT_HREF = 'https://admin.omniboard.devstand24.ru/';
const REFRESH_URL = `${API}/auth/refresh`;
const ME_URL = `${API}/auth/me`;
const ORGANIZATION_ID = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';
const memberships = [
  { organizationId: ORGANIZATION_ID, organizationName: 'Северный контур', role: 'owner' },
];

const session = {
  accessToken: 'access-token-value',
  expiresInSeconds: 900,
  user: {
    id: '0b5d2f7e-3c1a-4f55-9a52-6c2f3b6f9a10',
    email: 'anna.sokolova@example.com',
    displayName: 'Анна Соколова',
  },
};

const profile = { ...session.user, memberships };

describe('AppComponent', () => {
  const assign = vi.fn<(url: string) => void>();
  let http: HttpTestingController;

  beforeEach(() => {
    assign.mockReset();
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        provideHttpClientTesting(),
        { provide: API_ORIGIN, useValue: API },
        { provide: ORGANIZATION_CHOICE_STORAGE, useValue: { read: () => null, write: vi.fn() } },
        { provide: BROWSER_LOCATION, useValue: { href: () => CLIENT_HREF, assign } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  async function settle(
    fixture: ReturnType<typeof TestBed.createComponent<AppComponent>>,
    me: { status: number; body: object } = { status: 200, body: profile },
  ) {
    await TestBed.inject(ApplicationInitStatus).donePromise;
    await fixture.whenStable();
    fixture.detectChanges();
    for (const request of http.match(ME_URL)) {
      request.flush(me.body, { status: me.status, statusText: String(me.status) });
    }
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('проверка входа стартует при запуске приложения: POST /auth/refresh с cookie', () => {
    const request = http.expectOne(REFRESH_URL);

    expect(request.request.method).toBe('POST');
    expect(request.request.withCredentials).toBe(true);
    request.flush(session);
  });

  it('пока ответа нет, показывает «Проверяем вход…» и заголовок для экранного диктора', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    const element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();

    expect(element.querySelector('main h1')?.textContent).toBe('OmniBoard — администрирование');
    expect(element.querySelector('main [role="status"]')?.textContent).toContain('Проверяем вход');
    expect(element.querySelector('app-shell')).toBeNull();
    http.expectOne(REFRESH_URL).flush(session);
    await settle(fixture);
  });

  it(
    'при 200 показывает каркас с именем и email пользователя и первый раздел',
    async () => {
      const fixture = TestBed.createComponent(AppComponent);
      fixture.detectChanges();
      http.expectOne(REFRESH_URL).flush(session);
      await TestBed.inject(Router).navigateByUrl('/');
      const element = await settle(fixture);

      expect(element.querySelector('app-shell nav')).not.toBeNull();
      expect(element.querySelector('.user-name')?.textContent).toBe('Анна Соколова');
      expect(element.querySelector('.user-email')?.textContent).toBe('anna.sokolova@example.com');
      expect(element.querySelector('main h1')?.textContent.trim()).toBe('Пользователи');
      expect(assign).not.toHaveBeenCalled();
      for (const request of http.match(() => true)) request.error(new ProgressEvent('error'));
    },
    LAZY_ROUTE_LOAD_TIMEOUT_MS,
  );

  it('при 401 переходит на страницу входа API с redirect на текущий адрес', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();

    http.expectOne(REFRESH_URL).flush({}, { status: 401, statusText: 'Unauthorized' });
    const element = await settle(fixture);

    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith(
      `${API}/auth/login?redirect=${encodeURIComponent(CLIENT_HREF)}`,
    );
    expect(element.querySelector('main [role="status"]')?.textContent).toContain(
      'Переходим на страницу входа',
    );
    expect(element.querySelector('app-shell')).toBeNull();
  });

  it('при сбое сервера показывает ошибку без перехода и повторяет запрос по кнопке', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();

    http.expectOne(REFRESH_URL).flush({}, { status: 503, statusText: 'Unavailable' });
    const element = await settle(fixture);

    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Не удалось проверить вход',
    );
    expect(assign).not.toHaveBeenCalled();

    element.querySelector<HTMLButtonElement>('[role="alert"] button')?.click();
    http.expectOne(REFRESH_URL).flush(session);
    const afterRetry = await settle(fixture);

    expect(afterRetry.querySelector('.user-name')?.textContent).toBe('Анна Соколова');
  });

  it('пока /auth/me не ответил, показывает «Загружаем организации…» и запрашивает его с токеном', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    http.expectOne(REFRESH_URL).flush(session);
    await TestBed.inject(ApplicationInitStatus).donePromise;
    await fixture.whenStable();
    fixture.detectChanges();

    const request = http.expectOne(ME_URL);
    const element = fixture.nativeElement as HTMLElement;

    expect(request.request.headers.get('Authorization')).toBe(`Bearer ${session.accessToken}`);
    expect(element.querySelector('main [role="status"]')?.textContent).toContain(
      'Загружаем организации',
    );
    expect(element.querySelector('app-shell')).toBeNull();
    request.flush(profile);
    await settle(fixture);
  });

  it('без членств сообщает, что организации нет, и не открывает разделы', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    http.expectOne(REFRESH_URL).flush(session);

    const element = await settle(fixture, {
      status: 200,
      body: { ...session.user, memberships: [] },
    });

    expect(element.querySelector('main [role="status"]')?.textContent).toContain(
      'не состоите ни в одной организации',
    );
    expect(element.querySelector('app-shell')).toBeNull();
  });

  it('при сбое /auth/me показывает ошибку и повторяет запрос по кнопке', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    http.expectOne(REFRESH_URL).flush(session);
    const element = await settle(fixture, { status: 503, body: {} });

    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Не удалось загрузить организации',
    );
    expect(element.querySelector('app-shell')).toBeNull();

    element.querySelector<HTMLButtonElement>('[role="alert"] button')?.click();
    http.expectOne(ME_URL).flush(profile);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(element.querySelector('[role="alert"]')).toBeNull();
    expect(element.querySelector('app-shell')).not.toBeNull();
  });
});
