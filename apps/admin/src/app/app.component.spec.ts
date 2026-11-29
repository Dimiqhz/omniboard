import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AppComponent } from './app.component';
import { API_ORIGIN } from './auth/api-origin.token';
import { BROWSER_LOCATION } from './auth/browser-location';

const API = 'https://api.omniboard.devstand24.ru';
const CLIENT_HREF = 'https://admin.omniboard.devstand24.ru/';
const REFRESH_URL = `${API}/auth/refresh`;

const session = {
  accessToken: 'access-token-value',
  expiresInSeconds: 900,
  user: {
    id: '0b5d2f7e-3c1a-4f55-9a52-6c2f3b6f9a10',
    email: 'anna.sokolova@example.com',
    displayName: 'Анна Соколова',
  },
};

describe('AppComponent', () => {
  const assign = vi.fn<(url: string) => void>();
  let http: HttpTestingController;

  beforeEach(() => {
    assign.mockReset();
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_ORIGIN, useValue: API },
        { provide: BROWSER_LOCATION, useValue: { href: () => CLIENT_HREF, assign } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  async function settle(fixture: ReturnType<typeof TestBed.createComponent<AppComponent>>) {
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('показывает заголовок в mat-toolbar и «Проверяем вход…», пока ответа нет', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    const element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();

    expect(element.querySelector('mat-toolbar h1')?.textContent).toBe(
      'OmniBoard — администрирование',
    );
    expect(element.querySelector('main [role="status"]')?.textContent).toContain('Проверяем вход');
    http.expectOne(REFRESH_URL).flush(session);
    await settle(fixture);
  });

  it('при 200 показывает имя и email пользователя и примечание под панелью', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();

    const request = http.expectOne(REFRESH_URL);
    expect(request.request.method).toBe('POST');
    expect(request.request.withCredentials).toBe(true);
    request.flush(session);
    const element = await settle(fixture);

    expect(element.querySelector('mat-toolbar .user-name')?.textContent).toBe('Анна Соколова');
    expect(element.querySelector('mat-toolbar .user-email')?.textContent).toBe(
      'anna.sokolova@example.com',
    );
    expect(element.querySelector('main p')?.textContent).toContain('Пользователи, роли');
    expect(assign).not.toHaveBeenCalled();
  });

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
    expect(element.querySelector('.user-name')).toBeNull();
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
});
