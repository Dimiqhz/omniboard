import { StrictMode } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { App } from './app';
import type { AuthEnvironment } from '../auth/auth-environment';

const API_ORIGIN = 'https://api.omniboard.devstand24.ru';
const CLIENT_HREF = 'https://omniboard.devstand24.ru/boards/7?view=kanban';

const session = {
  accessToken: 'access-token-value',
  expiresInSeconds: 900,
  user: {
    id: '0b5d2f7e-3c1a-4f55-9a52-6c2f3b6f9a10',
    email: 'anna.sokolova@example.com',
    displayName: 'Анна Соколова',
  },
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function refreshCallCount(fetchFn: typeof fetch): number {
  return vi.mocked(fetchFn).mock.calls.filter(([url]) => url === `${API_ORIGIN}/auth/refresh`)
    .length;
}

function createEnvironment(fetchFn: typeof fetch) {
  const redirect = vi.fn<(url: string) => void>();
  const environment: AuthEnvironment = {
    apiOrigin: API_ORIGIN,
    fetch: fetchFn,
    currentHref: () => CLIENT_HREF,
    redirect,
  };
  return { environment, redirect };
}

describe('App', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('при загрузке вызывает POST /auth/refresh с credentials и показывает имя и email', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(200, session));
    const { environment, redirect } = createEnvironment(fetchFn);

    render(<App environment={environment} />);

    expect(await screen.findByText('Анна Соколова')).toBeInTheDocument();
    expect(screen.getByText('anna.sokolova@example.com')).toBeInTheDocument();
    expect(fetchFn).toHaveBeenCalledWith(
      `${API_ORIGIN}/auth/refresh`,
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    );
    expect(redirect).not.toHaveBeenCalled();
  });

  it('держит access-токен только в памяти: не пишет в localStorage и sessionStorage', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(200, session));
    const { environment } = createEnvironment(fetchFn);

    render(<App environment={environment} />);
    await screen.findByText('Анна Соколова');

    expect(window.localStorage).toHaveLength(0);
    expect(window.sessionStorage).toHaveLength(0);
    expect(document.body.textContent).not.toContain(session.accessToken);
  });

  it('при 401 переходит на страницу входа API с redirect на текущий адрес', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(401, {}));
    const { environment, redirect } = createEnvironment(fetchFn);

    render(<App environment={environment} />);

    expect(await screen.findByText('Переходим на страницу входа…')).toBeInTheDocument();
    expect(redirect).toHaveBeenCalledTimes(1);
    expect(redirect).toHaveBeenCalledWith(
      `${API_ORIGIN}/auth/login?redirect=${encodeURIComponent(CLIENT_HREF)}`,
    );
  });

  describe('запрос /auth/refresh при двойном запуске эффекта', () => {
    function deferredFetch() {
      let respond: (response: Response) => void = () => undefined;
      const fetchFn = vi.fn<typeof fetch>().mockReturnValue(
        new Promise<Response>((resolve) => {
          respond = resolve;
        }),
      );
      return {
        fetchFn,
        respond: (response: Response) => {
          respond(response);
        },
      };
    }

    it('под StrictMode отправляется один раз: второй запуск получает тот же запрос', async () => {
      const { fetchFn, respond } = deferredFetch();
      const { environment } = createEnvironment(fetchFn);

      render(
        <StrictMode>
          <App environment={environment} />
        </StrictMode>,
      );
      respond(jsonResponse(200, session));

      expect(await screen.findByText('Анна Соколова')).toBeInTheDocument();
      expect(refreshCallCount(fetchFn)).toBe(1);
    });

    it('под StrictMode при 401 уходит на вход один раз', async () => {
      const { fetchFn, respond } = deferredFetch();
      const { environment, redirect } = createEnvironment(fetchFn);

      render(
        <StrictMode>
          <App environment={environment} />
        </StrictMode>,
      );
      respond(jsonResponse(401, {}));

      expect(await screen.findByText('Переходим на страницу входа…')).toBeInTheDocument();
      expect(refreshCallCount(fetchFn)).toBe(1);
      expect(redirect).toHaveBeenCalledTimes(1);
    });

    it('не отменяет запрос при размонтировании: ответ с новым cookie не теряется', () => {
      const { fetchFn } = deferredFetch();
      const { environment } = createEnvironment(fetchFn);

      const { unmount } = render(<App environment={environment} />);
      unmount();

      const init = fetchFn.mock.calls[0]?.[1];
      expect(init?.signal?.aborted).toBe(false);
    });

    it('после сбоя повтор по кнопке отправляет новый запрос, а не берёт завершённый', async () => {
      const fetchFn = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(jsonResponse(503, {}))
        .mockResolvedValueOnce(jsonResponse(200, session));
      const { environment } = createEnvironment(fetchFn);

      render(
        <StrictMode>
          <App environment={environment} />
        </StrictMode>,
      );
      fireEvent.click(await screen.findByRole('button', { name: 'Повторить' }));

      expect(await screen.findByText('Анна Соколова')).toBeInTheDocument();
      expect(refreshCallCount(fetchFn)).toBe(2);
    });
  });

  it('при сбое сервера показывает ошибку без перехода на вход и даёт повторить', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(503, {}))
      .mockResolvedValueOnce(jsonResponse(200, session));
    const { environment, redirect } = createEnvironment(fetchFn);

    render(<App environment={environment} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось проверить вход');
    expect(redirect).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByText('Анна Соколова')).toBeInTheDocument();
    expect(refreshCallCount(fetchFn)).toBe(2);
  });

  it('при сетевой ошибке показывает ошибку и не уходит на вход', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'));
    const { environment, redirect } = createEnvironment(fetchFn);

    render(<App environment={environment} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось проверить вход');
    expect(redirect).not.toHaveBeenCalled();
  });

  it('не показывает пользователя, если ответ не соответствует контракту', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse(200, { ...session, accessToken: '' }));
    const { environment, redirect } = createEnvironment(fetchFn);

    render(<App environment={environment} />);

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('Анна Соколова')).not.toBeInTheDocument();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('берёт адрес API из VITE_API_ORIGIN и обращается к нему через fetch', async () => {
    vi.stubEnv('VITE_API_ORIGIN', API_ORIGIN);
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(200, session));
    vi.stubGlobal('fetch', fetchFn);

    render(<App />);

    expect(await screen.findByText('Анна Соколова')).toBeInTheDocument();
    expect(fetchFn).toHaveBeenCalledWith(`${API_ORIGIN}/auth/refresh`, expect.anything());
  });

  it('без VITE_API_ORIGIN сообщает о настройке и не делает запросов', () => {
    vi.stubEnv('VITE_API_ORIGIN', '');
    const fetchFn = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchFn);

    render(<App />);

    expect(screen.getByRole('alert')).toHaveTextContent('VITE_API_ORIGIN');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('показывает заголовок рабочего пространства в основной области страницы', () => {
    const fetchFn = vi.fn<typeof fetch>().mockReturnValue(new Promise(() => undefined));
    const { environment } = createEnvironment(fetchFn);

    render(<App environment={environment} />);

    expect(screen.getByRole('main')).toContainElement(
      screen.getByRole('heading', { level: 1, name: 'OmniBoard — рабочее пространство' }),
    );
    expect(screen.getByRole('status')).toHaveTextContent('Проверяем вход…');
  });
});

describe('маршруты Canvas', () => {
  const canvasId = '00000000-0000-4000-8000-000000000100';
  const projectId = '00000000-0000-4000-8000-000000000002';
  const timestamp = '2026-12-01T10:00:00.000Z';
  const canvas = {
    id: canvasId,
    projectId,
    name: 'Платёжный контур',
    revision: 3,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const view = {
    canvas,
    document: {
      nodes: [
        {
          id: '00000000-0000-4000-8000-000000000110',
          kind: 'service',
          position: { x: 0, y: 0 },
          size: null,
          label: 'Шлюз',
          description: '',
          technology: '',
          parentId: null,
        },
      ],
      edges: [],
    },
  };

  function renderAt(path: string) {
    window.history.replaceState(null, '', path);
    const fetchFn = vi.fn<typeof fetch>((input, init) => {
      const request = input instanceof Request ? input : new Request(input, init);
      const { pathname } = new URL(request.url);
      if (pathname === '/auth/refresh') return Promise.resolve(jsonResponse(200, session));
      if (pathname === '/projects') {
        return Promise.resolve(
          jsonResponse(200, {
            items: [
              {
                id: projectId,
                organizationId: '00000000-0000-4000-8000-000000000003',
                key: 'OMNI',
                name: 'Релиз 2.4',
                boards: [],
              },
            ],
          }),
        );
      }
      if (pathname === `/projects/${projectId}/canvases`) {
        return Promise.resolve(jsonResponse(200, { items: [canvas], nextCursor: null }));
      }
      if (pathname === `/canvases/${canvasId}`) return Promise.resolve(jsonResponse(200, view));
      return Promise.resolve(jsonResponse(404, {}));
    });
    const { environment } = createEnvironment(fetchFn);
    render(<App environment={environment} />);
  }

  it('на /canvas показывает схемы проекта, а ссылка ведёт на экран схемы', async () => {
    renderAt('/canvas');

    fireEvent.click(await screen.findByRole('link', { name: 'Платёжный контур' }));

    expect(await screen.findByText('Шлюз')).toBeInTheDocument();
    expect(window.location.pathname).toBe(`/canvases/${canvasId}`);
    expect(screen.getByRole('heading', { level: 1, name: 'Платёжный контур' })).toBeInTheDocument();
  });

  it('открывает схему сразу по адресу /canvases/:id, в том числе после перезагрузки страницы', async () => {
    renderAt(`/canvases/${canvasId}`);

    expect(await screen.findByText('Шлюз')).toBeInTheDocument();
    expect(screen.getByTestId('rf__wrapper')).toBeInTheDocument();
  });

  it('на экране схемы отмечает «Холст» текущим в боковой навигации', async () => {
    renderAt(`/canvases/${canvasId}`);

    const nav = await screen.findByRole('navigation', { name: 'Рабочее пространство' });

    expect(within(nav).getByRole('link', { name: 'Холст' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('не открывает схему по адресу с неверным идентификатором', async () => {
    renderAt('/canvases/not-a-uuid');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Страница не найдена' }),
    ).toBeInTheDocument();
  });
});
