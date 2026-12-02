import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import type { Canvas } from '@omniboard/contracts';
import { sessionRefreshed } from '../auth/session-slice';
import { ToastProvider } from '../shared/ui/toast-provider';
import { createAppStore } from '../store/store';
import { SESSION, createTestEnvironment, jsonResponse } from '../test/auth-fixtures';
import { PROJECTS, PROJECT_ID, uuid } from '../test/board-fixtures';
import { CanvasList } from './canvas-list';

const OTHER_PROJECT_ID = uuid(60);

function makeCanvas(n: number, name: string, projectId = PROJECT_ID): Canvas {
  return {
    id: uuid(400 + n),
    projectId,
    name,
    revision: n,
    createdAt: '2026-12-01T09:00:00.000Z',
    updatedAt: '2026-12-01T10:30:00.000Z',
  };
}

interface Call {
  readonly method: string;
  readonly path: string;
  readonly search: string;
  readonly body: unknown;
}

function renderList(respond: (call: Call) => Response) {
  const calls: Call[] = [];
  const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const url = new URL(request.url);
    const text = await request.text();
    const call = {
      method: request.method,
      path: url.pathname,
      search: url.search,
      body: text === '' ? null : (JSON.parse(text) as unknown),
    };
    calls.push(call);
    return respond(call);
  });
  const { environment } = createTestEnvironment(fetchFn);
  const store = createAppStore(environment);
  store.dispatch(sessionRefreshed(SESSION));
  render(
    <Provider store={store}>
      <ToastProvider>
        <CanvasList />
      </ToastProvider>
    </Provider>,
  );
  return { calls };
}

const projectsResponse = (call: Call): Response | null =>
  call.path === '/projects' ? jsonResponse(200, { items: PROJECTS }) : null;

describe('CanvasList', () => {
  it('показывает схемы проекта ссылками на экран схемы', async () => {
    renderList(
      (call) =>
        projectsResponse(call) ??
        jsonResponse(200, { items: [makeCanvas(1, 'Платёжный контур')], nextCursor: null }),
    );

    const link = await screen.findByRole('link', { name: 'Платёжный контур' });

    expect(link).toHaveAttribute('href', `/canvases/${uuid(401)}`);
  });

  it('при пустом проекте подсказывает создать первую схему', async () => {
    renderList(
      (call) => projectsResponse(call) ?? jsonResponse(200, { items: [], nextCursor: null }),
    );

    expect(
      await screen.findByText('В проекте пока нет схем. Создайте первую.'),
    ).toBeInTheDocument();
  });

  it('подгружает следующую страницу по курсору', async () => {
    const { calls } = renderList((call) => {
      const projects = projectsResponse(call);
      if (projects !== null) return projects;
      return call.search.includes('cursor=page-2')
        ? jsonResponse(200, { items: [makeCanvas(2, 'Очереди')], nextCursor: null })
        : jsonResponse(200, { items: [makeCanvas(1, 'Платёжный контур')], nextCursor: 'page-2' });
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Показать ещё' }));

    expect(await screen.findByRole('link', { name: 'Очереди' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Платёжный контур' })).toBeInTheDocument();
    expect(calls.filter((call) => call.search.includes('cursor=page-2'))).toHaveLength(1);
  });

  it('создаёт схему с названием из формы и открывает её', async () => {
    const created = makeCanvas(7, 'Новая схема');
    const { calls } = renderList((call) => {
      const projects = projectsResponse(call);
      if (projects !== null) return projects;
      if (call.method === 'POST') return jsonResponse(201, created);
      return jsonResponse(200, { items: [], nextCursor: null });
    });
    const create = await screen.findByRole('button', { name: 'Создать схему' });
    expect(create).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Название новой схемы'), {
      target: { value: '  Новая схема ' },
    });
    fireEvent.click(create);

    await waitFor(() => {
      expect(window.location.pathname).toBe(`/canvases/${created.id}`);
    });
    expect(calls.find((call) => call.method === 'POST')).toMatchObject({
      path: `/projects/${PROJECT_ID}/canvases`,
      body: { name: 'Новая схема' },
    });
  });

  it('сообщает об ошибке создания и остаётся на странице', async () => {
    window.history.replaceState(null, '', '/canvas');
    renderList((call) => {
      const projects = projectsResponse(call);
      if (projects !== null) return projects;
      if (call.method === 'POST') return jsonResponse(500, {});
      return jsonResponse(200, { items: [], nextCursor: null });
    });

    fireEvent.change(await screen.findByLabelText('Название новой схемы'), {
      target: { value: 'Схема' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Создать схему' }));

    expect(await screen.findByText('Не удалось создать схему.')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/canvas');
  });

  it('при ошибке загрузки схем предлагает повторить', async () => {
    let attempts = 0;
    renderList((call) => {
      const projects = projectsResponse(call);
      if (projects !== null) return projects;
      attempts += 1;
      return attempts === 1
        ? jsonResponse(500, {})
        : jsonResponse(200, { items: [makeCanvas(1, 'Платёжный контур')], nextCursor: null });
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('link', { name: 'Платёжный контур' })).toBeInTheDocument();
  });

  it('при нескольких проектах даёт выбрать проект и грузит его схемы', async () => {
    const { calls } = renderList((call) => {
      if (call.path === '/projects') {
        const [first] = PROJECTS;
        if (first === undefined) throw new Error('fixture is empty');
        return jsonResponse(200, {
          items: [
            first,
            { ...first, id: OTHER_PROJECT_ID, key: 'PAY', name: 'Платежи', boards: [] },
          ],
        });
      }
      return jsonResponse(200, { items: [], nextCursor: null });
    });

    fireEvent.change(await screen.findByLabelText('Проект'), {
      target: { value: OTHER_PROJECT_ID },
    });

    await waitFor(() => {
      expect(calls.some((call) => call.path === `/projects/${OTHER_PROJECT_ID}/canvases`)).toBe(
        true,
      );
    });
  });

  it('без проектов объясняет, что схем пока нет', async () => {
    renderList(() => jsonResponse(200, { items: [] }));

    expect(await screen.findByText(/У вас пока нет проектов/)).toBeInTheDocument();
  });
});
