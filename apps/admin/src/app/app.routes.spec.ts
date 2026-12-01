import { Title } from '@angular/platform-browser';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';
import { ADMIN_SECTIONS } from './sections/admin-sections';

describe('маршруты админки', () => {
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes, withComponentInputBinding())],
    });
    harness = await RouterTestingHarness.create();
  });

  it('разделов A1–A5 пять: пользователи, роли, биллинг, аналитика, CI/CD', () => {
    expect(ADMIN_SECTIONS.map((section) => section.label)).toEqual([
      'Пользователи',
      'Роли',
      'Биллинг',
      'Аналитика',
      'CI/CD',
    ]);
  });

  it.each(ADMIN_SECTIONS)(
    '/$path показывает заголовок и пустое состояние раздела',
    async ({ path, label, emptyText }) => {
      await harness.navigateByUrl(`/${path}`);
      const element = harness.routeNativeElement as HTMLElement;

      expect(element.querySelector('h1')?.textContent).toBe(label);
      expect(element.querySelector('p')?.textContent).toBe(emptyText);
      expect(TestBed.inject(Title).getTitle()).toBe(`${label} — OmniBoard — администрирование`);
    },
  );

  it('корень ведёт на первый раздел', async () => {
    await harness.navigateByUrl('/');

    expect(TestBed.inject(Title).getTitle()).toContain('Пользователи');
    expect((harness.routeNativeElement as HTMLElement).querySelector('h1')?.textContent).toBe(
      'Пользователи',
    );
  });

  it('неизвестный адрес показывает «Страница не найдена» со ссылкой на первый раздел', async () => {
    await harness.navigateByUrl('/unknown/path');
    const element = harness.routeNativeElement as HTMLElement;

    expect(element.querySelector('h1')?.textContent).toBe('Страница не найдена');
    expect(element.querySelector('a')?.getAttribute('href')).toBe('/users');
  });
});
