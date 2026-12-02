import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { THEME_STORAGE_KEY } from '@omniboard/tokens';
import { appConfig } from '../app.config';
import { AppComponent } from '../app.component';
import { API_ORIGIN } from '../auth/api-origin.token';
import { BROWSER_LOCATION } from '../auth/browser-location';
import { ORGANIZATION_CHOICE_STORAGE } from '../core/organization/organization-choice-storage';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import { WORKSPACE_ORIGIN } from './workspace-origin.token';

const API = 'https://api.omniboard.devstand24.ru';
const WORKSPACE = 'https://omniboard.devstand24.ru';

const session = {
  accessToken: 'access-token-value',
  expiresInSeconds: 900,
  user: {
    id: '0b5d2f7e-3c1a-4f55-9a52-6c2f3b6f9a10',
    email: 'anna.sokolova@example.com',
    displayName: 'Анна Соколова',
  },
};

const NORTH_ID = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';
const SOUTH_ID = 'c4e8a2b6-7d13-4f50-9a8e-1b6d3c5f7e20';
const north = { organizationId: NORTH_ID, organizationName: 'Северный контур', role: 'owner' };
const south = { organizationId: SOUTH_ID, organizationName: 'Южный цех', role: 'admin' };

describe('ShellComponent', () => {
  const writeChoice = vi.fn<(organizationId: string) => void>();
  let element: HTMLElement;
  let fixture: ReturnType<typeof TestBed.createComponent<AppComponent>>;

  async function render(initialUrl = '/', memberships: readonly object[] = [north]): Promise<void> {
    writeChoice.mockReset();
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        provideHttpClientTesting(),
        { provide: API_ORIGIN, useValue: API },
        { provide: WORKSPACE_ORIGIN, useValue: WORKSPACE },
        {
          provide: ORGANIZATION_CHOICE_STORAGE,
          useValue: { read: () => null, write: writeChoice },
        },
        {
          provide: BROWSER_LOCATION,
          useValue: { href: () => 'https://admin.omniboard.devstand24.ru/', assign: vi.fn() },
        },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    http.expectOne(`${API}/auth/refresh`).flush(session);
    await TestBed.inject(ApplicationInitStatus).donePromise;
    await fixture.whenStable();
    fixture.detectChanges();
    http.expectOne(`${API}/auth/me`).flush({ ...session.user, memberships });
    await TestBed.inject(Router).navigateByUrl(initialUrl);
    await fixture.whenStable();
    fixture.detectChanges();
    element = fixture.nativeElement as HTMLElement;
  }

  afterEach(() => {
    document.documentElement.removeAttribute('data-theme');
    window.localStorage.removeItem(THEME_STORAGE_KEY);
    document.querySelectorAll('.cdk-overlay-container').forEach((overlay) => {
      overlay.replaceChildren();
    });
  });

  it('боковая навигация: шесть разделов в порядке меню со ссылками на их адреса', async () => {
    await render();

    const links = [...element.querySelectorAll<HTMLAnchorElement>('nav[aria-label] a')];

    expect(links.map((link) => link.textContent.trim())).toEqual([
      'Пользователи',
      'Роли',
      'Проекты',
      'Биллинг',
      'Аналитика',
      'CI/CD',
    ]);
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/users',
      '/roles',
      '/projects',
      '/billing',
      '/analytics',
      '/cicd',
    ]);
  });

  it('текущий раздел помечен aria-current="page", остальные — нет', async () => {
    await render('/billing');

    const current = [...element.querySelectorAll('nav a[aria-current="page"]')];

    expect(current.map((link) => link.textContent.trim())).toEqual(['Биллинг']);
  });

  it('переход по ссылке меняет страницу и текущий пункт', async () => {
    await render('/users');

    element.querySelector<HTMLAnchorElement>('nav a[href="/roles"]')?.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element.querySelector('main h1')?.textContent).toBe('Роли');
      expect(element.querySelector('nav a[aria-current="page"]')?.textContent.trim()).toBe('Роли');
    });
  });

  it('переключатель портала предлагает workspace по адресу из окружения', async () => {
    await render();

    element.querySelector<HTMLButtonElement>('app-portal-switch button')?.click();
    await vi.waitFor(() => {
      const items = [...document.querySelectorAll<HTMLAnchorElement>('a[mat-menu-item]')];
      expect(items.map((item) => item.textContent.trim())).toEqual([
        'Рабочее пространство',
        'Администрирование',
      ]);
      expect(items[0]?.getAttribute('href')).toBe(WORKSPACE);
      expect(items[1]?.getAttribute('aria-current')).toBe('page');
    });
  });

  it('переключатель темы ставит data-theme на <html>, запоминает выбор и отмечает кнопку', async () => {
    await render();
    const buttons = () => [
      ...element.querySelectorAll<HTMLButtonElement>('app-theme-switch button'),
    ];
    expect(buttons().map((button) => button.getAttribute('aria-pressed'))).toEqual([
      'true',
      'false',
    ]);

    buttons()[1]?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(buttons().map((button) => button.getAttribute('aria-pressed'))).toEqual([
      'false',
      'true',
    ]);
  });

  describe('организации', () => {
    it('при одной организации показывает её название без переключателя', async () => {
      await render('/', [north]);

      expect(element.querySelector('select')).toBeNull();
      expect(element.querySelector('.shell__brand .shell__portal')?.textContent).toBe(
        'Северный контур',
      );
    });

    it('при нескольких организациях показывает переключатель с выбранной по умолчанию первой', async () => {
      await render('/', [north, south]);

      const options = [...element.querySelectorAll('option')].map((option) =>
        option.textContent.trim(),
      );

      expect(options).toEqual(['Северный контур', 'Южный цех']);
      expect(element.querySelector('select')?.value).toBe(NORTH_ID);
    });

    it('выбор другой организации запоминается и заново открывает раздел для неё', async () => {
      await render('/users', [north, south]);
      const select = element.querySelector('select');
      if (select === null) throw new Error('переключатель не показан');
      const sectionBefore = element.querySelector('main h1');

      select.value = SOUTH_ID;
      select.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      fixture.detectChanges();

      expect(writeChoice).toHaveBeenCalledWith(SOUTH_ID);
      expect(TestBed.inject(CurrentOrganization).require()).toBe(SOUTH_ID);
      expect(element.querySelector('main h1')).not.toBe(sectionBefore);
    });
  });
});
