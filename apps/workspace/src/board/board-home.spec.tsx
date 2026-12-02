import { render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { Pages } from '../app/pages';
import { ToastProvider } from '../shared/ui/toast-provider';
import { createAppStore } from '../store/store';
import { createTestEnvironment, jsonResponse } from '../test/auth-fixtures';
import { BOARD_ID, PROJECTS } from '../test/board-fixtures';

const ADMIN_ORIGIN = 'https://admin.omniboard.devstand24.ru';
const ORGANIZATION_ID = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';
const PROFILE_USER = {
  id: '0b5d2f7e-3c1a-4f55-9a52-6c2f3b6f9a10',
  email: 'anna.sokolova@example.com',
  displayName: 'Анна Соколова',
};

interface RenderOptions {
  readonly role: 'owner' | 'admin' | 'member' | 'viewer';
  readonly projects?: unknown;
  readonly adminOrigin?: string | null;
  readonly profileStatus?: number;
}

function renderHome({
  role,
  projects = [],
  adminOrigin = ADMIN_ORIGIN,
  profileStatus = 200,
}: RenderOptions) {
  window.history.replaceState(null, '', '/board');
  const paths: string[] = [];
  const fetchFn = vi.fn<typeof fetch>((input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const path = new URL(request.url).pathname;
    paths.push(path);
    if (path === '/projects') return Promise.resolve(jsonResponse(200, { items: projects }));
    if (path === '/auth/me') {
      return Promise.resolve(
        profileStatus === 200
          ? jsonResponse(200, {
              ...PROFILE_USER,
              memberships: [
                { organizationId: ORGANIZATION_ID, organizationName: 'Северный контур', role },
              ],
            })
          : jsonResponse(profileStatus, {}),
      );
    }
    return Promise.resolve(jsonResponse(404, {}));
  });
  const store = createAppStore(createTestEnvironment(fetchFn).environment);
  render(
    <Provider store={store}>
      <ToastProvider>
        <Pages adminOrigin={adminOrigin} />
      </ToastProvider>
    </Provider>,
  );
  return paths;
}

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('доска без проектов', () => {
  it.each(['owner', 'admin'] as const)(
    'для роли %s показывает ссылку «Создать проект» в админку',
    async (role) => {
      renderHome({ role });

      const link = await screen.findByRole('link', { name: 'Создать проект' });
      expect(link).toHaveAttribute('href', `${ADMIN_ORIGIN}/projects`);
      expect(screen.queryByText(/Когда вас добавят в проект/)).not.toBeInTheDocument();
    },
  );

  it.each(['member', 'viewer'] as const)(
    'для роли %s оставляет прежний текст и не показывает ссылку',
    async (role) => {
      renderHome({ role });

      expect(
        await screen.findByText(
          'У вас пока нет досок. Когда вас добавят в проект, они появятся здесь.',
        ),
      ).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Создать проект' })).not.toBeInTheDocument();
    },
  );

  it('без адреса админки владельцу показывается прежний текст', async () => {
    renderHome({ role: 'owner', adminOrigin: null });

    expect(await screen.findByText(/Когда вас добавят в проект/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Создать проект' })).not.toBeInTheDocument();
  });

  it('если членства не загрузились, показывает прежний текст', async () => {
    renderHome({ role: 'owner', profileStatus: 500 });

    expect(await screen.findByText(/Когда вас добавят в проект/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Создать проект' })).not.toBeInTheDocument();
  });

  it('с доской не запрашивает членства и ведёт на неё', async () => {
    const paths = renderHome({ role: 'owner', projects: PROJECTS });

    await waitFor(() => {
      expect(window.location.pathname).toBe(`/boards/${BOARD_ID}`);
    });
    expect(paths).not.toContain('/auth/me');
  });
});
