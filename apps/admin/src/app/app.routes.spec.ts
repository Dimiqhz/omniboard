import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Title } from '@angular/platform-browser';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideEffects } from '@ngrx/effects';
import { provideStore } from '@ngrx/store';
import { routes } from './app.routes';
import { API_ORIGIN } from './auth/api-origin.token';
import { CurrentOrganization } from './core/organization/current-organization.service';
import { ADMIN_SECTIONS } from './sections/admin-sections';

const ORGANIZATION_ID = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';

const PAGES = [
  { path: 'users', title: 'Пользователи', heading: 'Пользователи' },
  { path: 'roles', title: 'Роли', heading: 'Роли' },
  { path: 'projects', title: 'Проекты', heading: 'Проекты' },
  { path: 'billing', title: 'Биллинг (демо)', heading: 'Биллинг (демо)' },
  { path: 'analytics', title: 'Аналитика', heading: 'Аналитика' },
  { path: 'cicd', title: 'CI/CD', heading: 'CI/CD' },
] as const;

describe('маршруты админки', () => {
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideStore(),
        provideEffects(),
        { provide: API_ORIGIN, useValue: 'https://api.omniboard.devstand24.ru' },
      ],
    });
    TestBed.inject(CurrentOrganization).select(ORGANIZATION_ID);
    harness = await RouterTestingHarness.create();
  });

  it('разделов шесть: пользователи, роли, проекты, биллинг, аналитика, CI/CD', () => {
    expect(ADMIN_SECTIONS.map((section) => section.label)).toEqual([
      'Пользователи',
      'Роли',
      'Проекты',
      'Биллинг',
      'Аналитика',
      'CI/CD',
    ]);
  });

  it('у каждого раздела меню есть страница с тем же адресом', () => {
    expect(PAGES.map((page) => page.path)).toEqual(ADMIN_SECTIONS.map((section) => section.path));
  });

  it.each(PAGES)('/$path показывает страницу «$heading» с заголовком вкладки', async (page) => {
    await harness.navigateByUrl(`/${page.path}`);
    const element = harness.routeNativeElement as HTMLElement;

    expect(element.querySelector('h1')?.textContent.trim()).toBe(page.heading);
    expect(TestBed.inject(Title).getTitle()).toBe(page.title);
  });

  it('корень ведёт на первый раздел', async () => {
    await harness.navigateByUrl('/');

    expect(TestBed.inject(Title).getTitle()).toBe('Пользователи');
    expect(
      (harness.routeNativeElement as HTMLElement).querySelector('h1')?.textContent.trim(),
    ).toBe('Пользователи');
  });

  it('неизвестный адрес показывает «Страница не найдена» со ссылкой на первый раздел', async () => {
    await harness.navigateByUrl('/unknown/path');
    const element = harness.routeNativeElement as HTMLElement;

    expect(element.querySelector('h1')?.textContent).toBe('Страница не найдена');
    expect(element.querySelector('a')?.getAttribute('href')).toBe('/users');
  });
});
