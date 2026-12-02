import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { SESSION, createTestEnvironment, jsonResponse } from '../test/auth-fixtures';
import { App } from './app';

const ADMIN_ORIGIN = 'https://admin.omniboard.devstand24.ru';

function renderSignedIn(path: string, adminOrigin: string | null = ADMIN_ORIGIN) {
  window.history.replaceState(null, '', path);
  const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(200, SESSION));
  const { environment } = createTestEnvironment(fetchFn);
  render(<App environment={environment} adminOrigin={adminOrigin} />);
  return screen.findByRole('navigation', { name: 'Рабочее пространство' });
}

describe('каркас workspace', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
  });

  it('с корня ведёт на доску и отмечает её в навигации', async () => {
    const nav = await renderSignedIn('/');

    expect(await screen.findByRole('heading', { level: 1, name: 'Доска' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/board');
    expect(within(nav).getByRole('link', { name: 'Доска' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('переходит между разделами без перезагрузки и переносит отметку текущего', async () => {
    const nav = await renderSignedIn('/board');

    fireEvent.click(within(nav).getByRole('link', { name: 'Чат' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Чат' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Чат' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: 'Доска' })).not.toHaveAttribute('aria-current');
    expect(window.location.pathname).toBe('/chat');
  });

  it('следует за кнопкой «назад» браузера', async () => {
    await renderSignedIn('/board');
    fireEvent.click(screen.getByRole('link', { name: 'Чат' }));
    await screen.findByRole('heading', { level: 1, name: 'Чат' });

    act(() => {
      window.history.replaceState(null, '', '/board');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(await screen.findByRole('heading', { level: 1, name: 'Доска' })).toBeInTheDocument();
  });

  it('ведёт «Холст» ссылкой на список схем', async () => {
    const nav = await renderSignedIn('/board');

    expect(within(nav).getByRole('link', { name: 'Холст' })).toHaveAttribute('href', '/canvas');
  });

  it('на /canvas отмечает «Холст» текущим, а «Доска» — нет', async () => {
    const nav = await renderSignedIn('/canvas');

    expect(within(nav).getByRole('link', { name: 'Холст' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: 'Доска' })).not.toHaveAttribute('aria-current');
  });

  it('на неизвестном адресе показывает «Страница не найдена» со ссылкой на доску', async () => {
    await renderSignedIn('/nope');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Страница не найдена' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'доску' })).toHaveAttribute('href', '/board');
  });

  it('показывает пользователя в боковой панели', async () => {
    await renderSignedIn('/board');

    expect(screen.getByText('Анна Соколова')).toBeInTheDocument();
    expect(screen.getByText('anna.sokolova@example.com')).toBeInTheDocument();
  });

  describe('переключатель портала', () => {
    it('предлагает администрирование ссылкой на проверенный origin', async () => {
      await renderSignedIn('/board');

      fireEvent.click(screen.getByRole('button', { name: 'Рабочее пространство' }));

      expect(screen.getByRole('menuitemradio', { name: 'Рабочее пространство' })).toHaveAttribute(
        'aria-checked',
        'true',
      );
      expect(screen.getByRole('menuitemradio', { name: 'Администрирование' })).toHaveAttribute(
        'href',
        ADMIN_ORIGIN,
      );
    });

    it('без адреса админки не предлагает переход', async () => {
      await renderSignedIn('/board', null);

      fireEvent.click(screen.getByRole('button', { name: 'Рабочее пространство' }));

      expect(
        screen.queryByRole('menuitemradio', { name: 'Администрирование' }),
      ).not.toBeInTheDocument();
    });
  });

  describe('переключатель темы', () => {
    it('по умолчанию тёмная; светлая ставит data-theme и запоминает выбор', async () => {
      await renderSignedIn('/board');
      const group = screen.getByRole('group', { name: 'Тема оформления' });
      expect(within(group).getByRole('button', { name: 'Тёмная' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );

      fireEvent.click(within(group).getByRole('button', { name: 'Светлая' }));

      expect(document.documentElement.dataset.theme).toBe('light');
      expect(window.localStorage.getItem('ob-theme')).toBe('light');
      expect(within(group).getByRole('button', { name: 'Светлая' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(within(group).getByRole('button', { name: 'Тёмная' })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
    });

    it('показывает уже применённую тему из data-theme', async () => {
      document.documentElement.dataset.theme = 'light';
      await renderSignedIn('/board');

      expect(screen.getByRole('button', { name: 'Светлая' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    });
  });
});
