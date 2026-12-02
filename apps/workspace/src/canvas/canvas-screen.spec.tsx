import {
  act,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { Provider } from 'react-redux';
import type { CanvasOperation, CanvasView, PresenceParticipant } from '@omniboard/contracts';
import { sessionRefreshed } from '../auth/session-slice';
import { RealtimeContext } from '../realtime/realtime-context';
import { createRealtimeClient, type RealtimeClient } from '../realtime/realtime-client';
import { ToastProvider } from '../shared/ui/toast-provider';
import { createAppStore } from '../store/store';
import { SESSION, createTestEnvironment, jsonResponse } from '../test/auth-fixtures';
import { uuid } from '../test/board-fixtures';
import {
  BACKEND_GROUP,
  BILLING,
  CANVAS_ID,
  CANVAS_ROOM,
  GATEWAY,
  GATEWAY_TO_BILLING,
  ORDERS_DB,
  canvasChangedEvent,
  canvasCursorEvent,
  canvasJoinAck,
  canvasPresenceJoinedEvent,
  canvasSelectionEvent,
  makeChangeset,
  makeDocument,
  makeEdge,
  makeGroup,
  makeNode,
  makeView,
} from '../test/canvas-fixtures';
import { createFakeConnection } from '../test/fake-socket';
import { CanvasScreen } from './canvas-screen';
import { CANVAS_SNAP_GRID } from './to-flow-elements';

const QUEUE = uuid(114);
const EXTERNAL = uuid(115);
const NOTE = uuid(116);
const PEER_CONNECTION = 'conn-ivan';
const PEER: PresenceParticipant = {
  connectionId: PEER_CONNECTION,
  userId: uuid(31),
  displayName: 'Иван Петров',
};

const baseView = (): CanvasView =>
  makeView(
    4,
    makeDocument(
      [
        makeNode(GATEWAY, { label: 'Шлюз', technology: 'Nginx', description: 'Входная точка' }),
        makeNode(BILLING, {
          label: 'Биллинг',
          parentId: BACKEND_GROUP,
          position: { x: 40, y: 60 },
        }),
        makeGroup(BACKEND_GROUP, { label: 'Бэкенд', position: { x: 300, y: 100 } }),
        makeNode(ORDERS_DB, { kind: 'database', label: 'Заказы' }),
        makeNode(QUEUE, { kind: 'queue', label: 'События' }),
        makeNode(EXTERNAL, { kind: 'external', label: 'Банк' }),
        makeNode(NOTE, { kind: 'note', label: 'Договорённость' }),
      ],
      [makeEdge(GATEWAY_TO_BILLING, GATEWAY, BILLING, 'REST')],
    ),
  );

interface ApiCall {
  readonly method: string;
  readonly path: string;
  readonly search: string;
  readonly body: unknown;
}

type Responder = (call: ApiCall) => Response;

function renderScreen(
  view: CanvasView = baseView(),
  snapshotStatus = 200,
  participants: readonly PresenceParticipant[] = [],
) {
  const connection = createFakeConnection();
  connection.socket.autoRespond = (intent) => {
    if (intent.event === 'room.join') intent.respond(canvasJoinAck(participants));
  };
  const calls: ApiCall[] = [];
  const responders = new Map<string, Responder>();
  responders.set(`GET /canvases/${CANVAS_ID}`, () => jsonResponse(snapshotStatus, view));
  const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const url = new URL(request.url);
    const text = await request.text();
    const call: ApiCall = {
      method: request.method,
      path: url.pathname,
      search: url.search,
      body: text === '' ? null : (JSON.parse(text) as unknown),
    };
    calls.push(call);
    return responders.get(`${call.method} ${call.path}`)?.(call) ?? jsonResponse(404, {});
  });
  const { environment } = createTestEnvironment(fetchFn);
  let client: RealtimeClient | null = null;
  const store = createAppStore(environment, () => client);
  client = createRealtimeClient({
    url: environment.apiOrigin,
    getAccessToken: () => 'token',
    refreshAccess: () => Promise.resolve(true),
    connect: connection.connector,
  });
  store.dispatch(sessionRefreshed(SESSION));
  render(
    <Provider store={store}>
      <RealtimeContext.Provider value={client}>
        <ToastProvider>
          <CanvasScreen canvasId={CANVAS_ID} />
        </ToastProvider>
      </RealtimeContext.Provider>
    </Provider>,
  );
  act(() => {
    connection.socket.serverConnects();
  });
  const serverEmits = (event: string, payload: unknown) => {
    act(() => {
      connection.socket.serverEmits(event, payload);
    });
  };
  return { ...connection, calls, responders, serverEmits, store };
}

type Harness = ReturnType<typeof renderScreen>;

async function openScreen(
  view?: CanvasView,
  participants?: readonly PresenceParticipant[],
): Promise<Harness> {
  const harness = renderScreen(view, undefined, participants);
  await screen.findByText('Шлюз');
  return harness;
}

const nodeElement = (label: string): HTMLElement => {
  const element = screen.getByText(label).closest<HTMLElement>('.react-flow__node');
  if (element === null) throw new Error(`no node for ${label}`);
  return element;
};

const flowRoot = (): HTMLElement => screen.getByTestId('rf__wrapper');

function operationsSent(harness: Harness): CanvasOperation[] {
  return harness.socket.ackedOf('canvas.operation').map((intent) => {
    const payload = intent.payload as { operation: CanvasOperation };
    return payload.operation;
  });
}

const respondToOperation = (harness: Harness, index: number, ack: unknown) => {
  const intent = harness.socket.ackedOf('canvas.operation')[index];
  if (intent === undefined) throw new Error('operation was not sent');
  act(() => {
    intent.respond(ack);
  });
};

function fireMouse(
  type: 'mouseDown' | 'mouseMove' | 'mouseUp',
  target: Element | Window,
  clientX: number,
  clientY: number,
) {
  const event = createEvent[type](target, { clientX, clientY, button: 0 });
  Object.defineProperty(event, 'view', { value: window });
  fireEvent(target, event);
}

function selectNode(label: string) {
  fireEvent.click(nodeElement(label));
}

describe('экран Canvas: схема на экране', () => {
  it('показывает пять видов узлов и группу, связь с подписью и вложенность через родителя', async () => {
    await openScreen();

    for (const [label, kind] of [
      ['Шлюз', 'service'],
      ['Заказы', 'database'],
      ['События', 'queue'],
      ['Банк', 'external'],
      ['Договорённость', 'note'],
      ['Бэкенд', 'group'],
    ] as const) {
      expect(nodeElement(label)).toHaveClass(`react-flow__node-${kind}`);
    }
    expect(nodeElement('Бэкенд')).toHaveClass('parent');
    expect(nodeElement('Биллинг')).not.toHaveClass('parent');
    expect(screen.getByText('REST')).toBeInTheDocument();
    expect(screen.getByText('Nginx')).toBeInTheDocument();
    expect(screen.getByText('Входная точка')).toBeInTheDocument();
  });

  it('содержит мини-карту и сетку фона', async () => {
    await openScreen();

    expect(screen.getByTestId('rf__minimap')).toBeInTheDocument();
    expect(screen.getByTestId('rf__background')).toBeInTheDocument();
  });

  it('до получения снимка показывает загрузку', async () => {
    renderScreen();

    expect(screen.getByText('Загружаем схему…')).toBeInTheDocument();
    await screen.findByText('Шлюз');
  });

  it('при 404 снимка сообщает, что схемы нет или нет доступа, и не показывает редактор', async () => {
    renderScreen(baseView(), 404);

    expect(
      await screen.findByText('Схема не найдена или у вас нет к ней доступа.'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('rf__wrapper')).not.toBeInTheDocument();
  });
});

describe('экран Canvas: присутствие', () => {
  it('показывает курсор другого участника с именем в координатах схемы', async () => {
    const harness = await openScreen(undefined, [PEER]);
    harness.serverEmits('cursor.moved', canvasCursorEvent(PEER_CONNECTION, 120, 80));

    const cursors = document.querySelector<HTMLElement>('.ob-canvas-cursors');
    const name = within(cursors ?? document.body).getByText('Иван Петров');
    expect(name.closest<HTMLElement>('.ob-canvas-cursors__item')?.style.transform).toBe(
      'translate(120px, 80px)',
    );
  });

  it('подсвечивает выделенный участником узел его именем и цветом', async () => {
    const harness = await openScreen(undefined, [PEER]);
    harness.serverEmits('selection.changed', canvasSelectionEvent(PEER_CONNECTION, [GATEWAY]));

    expect(within(nodeElement('Шлюз')).getByText('Иван Петров')).toBeInTheDocument();
    expect(within(nodeElement('Шлюз')).getByText('Шлюз').closest('.ob-canvas-node')).toHaveClass(
      'ob-canvas-node--peer',
    );
    expect(within(nodeElement('Заказы')).queryByText('Иван Петров')).not.toBeInTheDocument();
  });

  it('показывает в шапке аватары, когда на схеме больше одного человека', async () => {
    const harness = await openScreen(undefined, [PEER]);
    expect(screen.queryByRole('group', { name: /Сейчас на схеме/ })).not.toBeInTheDocument();

    harness.serverEmits(
      'presence.joined',
      canvasPresenceJoinedEvent({
        connectionId: 'conn-me',
        userId: uuid(32),
        displayName: 'Анна Соколова',
      }),
    );

    expect(screen.getByRole('group', { name: 'Сейчас на схеме: 2 человека' })).toBeInTheDocument();
  });

  it('отправляет свой курсор в координатах схемы и не чаще одного раза в окно троттлинга', async () => {
    const harness = await openScreen();
    const viewport = document.querySelector<HTMLElement>('.react-flow__viewport');
    const match = /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\((-?[\d.]+)\)/.exec(
      viewport?.style.transform ?? '',
    );
    const [offsetX, offsetY, zoom] = [Number(match?.[1]), Number(match?.[2]), Number(match?.[3])];

    fireEvent.mouseMove(flowRoot(), { clientX: 300, clientY: 200 });
    fireEvent.mouseMove(flowRoot(), { clientX: 320, clientY: 220 });

    const sent = harness.socket.emittedOf('cursor.move');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      room: CANVAS_ROOM,
      x: (300 - offsetX) / zoom,
      y: (200 - offsetY) / zoom,
    });
  });

  it('отправляет выделение узла в комнату схемы', async () => {
    const harness = await openScreen();

    selectNode('Шлюз');

    await waitFor(() => {
      expect(harness.socket.emittedOf('selection.change')).toContainEqual(
        expect.objectContaining({ room: CANVAS_ROOM, nodeIds: [GATEWAY] }),
      );
    });
  });
});

describe('экран Canvas: операции', () => {
  it('добавляет узел кнопкой панели: операция node.create уходит на сервер, узел виден сразу', async () => {
    const harness = await openScreen();

    fireEvent.click(screen.getByRole('button', { name: 'Очередь' }));

    await waitFor(() => {
      expect(operationsSent(harness)).toHaveLength(1);
    });
    const [operation] = operationsSent(harness);
    expect(operation).toMatchObject({
      type: 'node.create',
      node: { kind: 'queue', label: 'Очередь', parentId: null, size: null },
    });
    expect(screen.getAllByText('Очередь', { selector: '.ob-canvas-node__label' })).toHaveLength(1);
  });

  it('перетаскивание узла отправляет node.move с позицией, выровненной по сетке', async () => {
    const harness = await openScreen();
    const element = nodeElement('Шлюз');

    fireMouse('mouseDown', element, 100, 100);
    fireMouse('mouseMove', window, 160, 130);
    fireMouse('mouseMove', window, 260, 230);
    fireMouse('mouseUp', window, 260, 230);

    await waitFor(() => {
      expect(operationsSent(harness)).toHaveLength(1);
    });
    const [operation] = operationsSent(harness);
    expect(operation).toMatchObject({ type: 'node.move', nodeId: GATEWAY });
    if (operation?.type !== 'node.move') throw new Error('expected node.move');
    const [stepX, stepY] = CANVAS_SNAP_GRID;
    expect(operation.position.x % stepX).toBe(0);
    expect(operation.position.y % stepY).toBe(0);
    expect(operation.position).not.toEqual({ x: 0, y: 0 });
  });

  it('откатывает узел из отображения, когда сервер отклонил операцию, и объясняет причину', async () => {
    const harness = await openScreen();
    fireEvent.click(screen.getByRole('button', { name: 'Заметка' }));
    await waitFor(() => {
      expect(operationsSent(harness)).toHaveLength(1);
    });
    expect(screen.getAllByText('Заметка', { selector: '.ob-canvas-node__label' })).toHaveLength(1);

    respondToOperation(harness, 0, {
      ok: false,
      error: { code: 'forbidden', message: 'нет прав' },
    });

    await waitFor(() => {
      expect(screen.queryAllByText('Заметка', { selector: '.ob-canvas-node__label' })).toHaveLength(
        0,
      );
    });
    expect(screen.getByRole('alert')).toHaveTextContent('У вас нет прав менять эту схему.');
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('оставляет узел, когда операция подтверждена changeset-ом с её opId', async () => {
    const harness = await openScreen();
    fireEvent.click(screen.getByRole('button', { name: 'Сервис' }));
    await waitFor(() => {
      expect(operationsSent(harness)).toHaveLength(1);
    });
    const [operation] = operationsSent(harness);
    if (operation?.type !== 'node.create') throw new Error('expected node.create');

    respondToOperation(harness, 0, { ok: true, data: { revision: 5 } });
    harness.serverEmits(
      'canvas.changed',
      canvasChangedEvent(
        makeChangeset(5, { opId: operation.opId, upsertedNodes: [operation.node] }),
      ),
    );

    await waitFor(() => {
      expect(harness.store.getState().canvasSync.entries[CANVAS_ID]?.revision).toBe(5);
    });
    expect(harness.store.getState().canvasSync.entries[CANVAS_ID]?.pending).toHaveLength(0);
    expect(screen.getAllByText('Сервис', { selector: '.ob-canvas-node__label' })).toHaveLength(1);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('экран Canvas: инспектор и удаление', () => {
  it('правка названия в инспекторе отправляет node.update только с этим полем', async () => {
    const harness = await openScreen();
    selectNode('Шлюз');

    const field = await screen.findByLabelText('Название');
    fireEvent.change(field, { target: { value: '  API-шлюз ' } });
    fireEvent.blur(field);

    await waitFor(() => {
      expect(operationsSent(harness)).toHaveLength(1);
    });
    expect(operationsSent(harness)[0]).toMatchObject({
      type: 'node.update',
      nodeId: GATEWAY,
      patch: { label: 'API-шлюз' },
    });
    expect(
      screen.getByText('API-шлюз', { selector: '.ob-canvas-node__label' }),
    ).toBeInTheDocument();
  });

  it('не отправляет пустое название и показывает ошибку', async () => {
    const harness = await openScreen();
    selectNode('Шлюз');

    const field = await screen.findByLabelText('Название');
    fireEvent.change(field, { target: { value: '   ' } });
    fireEvent.blur(field);

    expect(await screen.findByText('Название не может быть пустым.')).toBeInTheDocument();
    expect(operationsSent(harness)).toHaveLength(0);
  });

  it('правит подпись связи через edge.update', async () => {
    const harness = await openScreen();
    fireEvent.click(document.querySelector(`[data-id="${GATEWAY_TO_BILLING}"]`) ?? document.body);

    const field = await screen.findByLabelText('Подпись');
    fireEvent.change(field, { target: { value: 'gRPC' } });
    fireEvent.blur(field);

    await waitFor(() => {
      expect(operationsSent(harness)).toHaveLength(1);
    });
    expect(operationsSent(harness)[0]).toMatchObject({
      type: 'edge.update',
      edgeId: GATEWAY_TO_BILLING,
      patch: { label: 'gRPC' },
    });
  });

  it('клавиша Delete удаляет выделенный узел одной операцией node.delete, связи удаляет сервер', async () => {
    const harness = await openScreen();
    selectNode('Биллинг');

    fireEvent.keyDown(document.body, { key: 'Delete', code: 'Delete' });

    await waitFor(() => {
      expect(operationsSent(harness)).toHaveLength(1);
    });
    expect(operationsSent(harness)[0]).toMatchObject({ type: 'node.delete', nodeId: BILLING });
  });

  it('удаление выделения из 30 узлов доходит до сервера целиком: очередь отправки держит темп ниже лимита шлюза', async () => {
    const NODE_COUNT = 30;
    const GATEWAY_LIMIT_PER_SECOND = 20;
    const crowd = Array.from({ length: NODE_COUNT }, (_, index) =>
      makeNode(uuid(2000 + index), { label: `Узел ${String(index + 1)}` }),
    );
    const harness = await openScreen(
      makeView(4, makeDocument([makeNode(GATEWAY, { label: 'Шлюз' }), ...crowd])),
    );
    const sentAtMs: number[] = [];
    const joinResponder = harness.socket.autoRespond;
    harness.socket.autoRespond = (intent) => {
      if (intent.event !== 'canvas.operation') {
        joinResponder?.(intent);
        return;
      }
      const nowMs = Date.now();
      sentAtMs.push(nowMs);
      const inLastSecond = sentAtMs.filter((sent) => nowMs - sent < 1000).length;
      if (inLastSecond > GATEWAY_LIMIT_PER_SECOND) {
        intent.respond({ ok: false, error: { code: 'rate_limited', message: 'Слишком много' } });
      }
    };
    fireEvent.keyDown(document.body, { key: 'Control', code: 'ControlLeft' });
    for (const node of crowd) fireEvent.click(nodeElement(node.label));
    fireEvent.keyUp(document.body, { key: 'Control', code: 'ControlLeft' });

    fireEvent.keyDown(document.body, { key: 'Delete', code: 'Delete' });

    await waitFor(
      () => {
        expect(operationsSent(harness)).toHaveLength(NODE_COUNT);
      },
      { timeout: 4000 },
    );
    expect(operationsSent(harness).map((operation) => operation.type)).toEqual(
      Array.from({ length: NODE_COUNT }, () => 'node.delete'),
    );
    expect(harness.store.getState().canvasSync.entries[CANVAS_ID]).toMatchObject({
      lastRejection: null,
    });
    expect(screen.queryByText('Слишком много правок подряд')).not.toBeInTheDocument();
  });

  it('клавиша Delete при выделенной связи отправляет edge.delete', async () => {
    const harness = await openScreen();
    fireEvent.click(document.querySelector(`[data-id="${GATEWAY_TO_BILLING}"]`) ?? document.body);
    await screen.findByLabelText('Подпись');

    fireEvent.keyDown(document.body, { key: 'Delete', code: 'Delete' });

    await waitFor(() => {
      expect(operationsSent(harness)).toHaveLength(1);
    });
    expect(operationsSent(harness)[0]).toMatchObject({
      type: 'edge.delete',
      edgeId: GATEWAY_TO_BILLING,
    });
  });

  it('удаление группы не удаляет вложенные узлы: уходит только node.delete группы', async () => {
    const harness = await openScreen();
    selectNode('Бэкенд');

    fireEvent.keyDown(document.body, { key: 'Delete', code: 'Delete' });

    await waitFor(() => {
      expect(operationsSent(harness)).toHaveLength(1);
    });
    expect(operationsSent(harness)[0]).toMatchObject({
      type: 'node.delete',
      nodeId: BACKEND_GROUP,
    });
  });

  it('кнопка «Удалить узел» отправляет node.delete', async () => {
    const harness = await openScreen();
    selectNode('Заказы');

    fireEvent.click(await screen.findByRole('button', { name: 'Удалить узел' }));

    await waitFor(() => {
      expect(operationsSent(harness)).toHaveLength(1);
    });
    expect(operationsSent(harness)[0]).toMatchObject({ type: 'node.delete', nodeId: ORDERS_DB });
  });

  it('выбор группы переносит узел в неё, сохраняя его место на схеме', async () => {
    const harness = await openScreen();
    selectNode('Шлюз');

    fireEvent.change(await screen.findByLabelText('Группа'), { target: { value: BACKEND_GROUP } });

    await waitFor(() => {
      expect(operationsSent(harness)).toHaveLength(1);
    });
    expect(operationsSent(harness)[0]).toMatchObject({
      type: 'node.move',
      nodeId: GATEWAY,
      parentId: BACKEND_GROUP,
      position: { x: -300, y: -100 },
    });
  });
});

const VERSION_ONE = {
  id: uuid(201),
  canvasId: CANVAS_ID,
  number: 1,
  label: 'Перед миграцией',
  revision: 2,
  createdBy: null,
  createdAt: '2026-12-01T09:30:00.000Z',
};
const VERSION_TWO = { ...VERSION_ONE, id: uuid(202), number: 2, label: 'После миграции' };

describe('экран Canvas: версии', () => {
  async function openVersions() {
    fireEvent.click(screen.getByRole('button', { name: 'Версии' }));
    return screen.findByRole('complementary', { name: 'Версии' });
  }

  it('показывает версии страницами по курсору', async () => {
    const harness = await openScreen();
    harness.responders.set(`GET /canvases/${CANVAS_ID}/versions`, (call) =>
      call.search.includes('cursor=next-1')
        ? jsonResponse(200, { items: [VERSION_ONE], nextCursor: null })
        : jsonResponse(200, { items: [VERSION_TWO], nextCursor: 'next-1' }),
    );

    const panel = await openVersions();

    expect(await within(panel).findByText('После миграции')).toBeInTheDocument();
    expect(within(panel).queryByText('Перед миграцией')).not.toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('button', { name: 'Показать ещё' }));
    expect(await within(panel).findByText('Перед миграцией')).toBeInTheDocument();
    expect(
      harness.calls.some(
        (call) => call.path.endsWith('/versions') && call.search.includes('cursor=next-1'),
      ),
    ).toBe(true);
  });

  it('сохраняет версию под названием и отклоняет пустое название', async () => {
    const harness = await openScreen();
    harness.responders.set(`GET /canvases/${CANVAS_ID}/versions`, () =>
      jsonResponse(200, { items: [], nextCursor: null }),
    );
    harness.responders.set(`POST /canvases/${CANVAS_ID}/versions`, () =>
      jsonResponse(201, VERSION_TWO),
    );
    const panel = await openVersions();
    const save = within(panel).getByRole('button', { name: 'Сохранить версию' });
    expect(save).toBeDisabled();

    fireEvent.change(within(panel).getByLabelText('Название версии'), {
      target: { value: ' После миграции ' },
    });
    fireEvent.click(save);

    expect(await screen.findByText('Версия № 2 сохранена.')).toBeInTheDocument();
    const post = harness.calls.find(
      (call) => call.method === 'POST' && call.path.endsWith('/versions'),
    );
    expect(post?.body).toEqual({ label: 'После миграции' });
  });

  it('откатывает схему к версии после подтверждения и показывает документ из ответа', async () => {
    const harness = await openScreen();
    harness.responders.set(`GET /canvases/${CANVAS_ID}/versions`, () =>
      jsonResponse(200, { items: [VERSION_ONE], nextCursor: null }),
    );
    const restored = makeView(9, makeDocument([makeNode(GATEWAY, { label: 'Шлюз до миграции' })]));
    harness.responders.set(`POST /canvases/${CANVAS_ID}/versions/${VERSION_ONE.id}/restore`, () =>
      jsonResponse(200, restored),
    );
    const panel = await openVersions();

    fireEvent.click(await within(panel).findByRole('button', { name: 'Откатить к версии 1' }));
    expect(within(panel).getByText(/Текущая схема сохранится как «до отката»/)).toBeInTheDocument();
    expect(harness.calls.some((call) => call.path.endsWith('/restore'))).toBe(false);
    fireEvent.click(within(panel).getByRole('button', { name: 'Откатить' }));

    expect(await screen.findByText('Схема откачена к версии № 1.')).toBeInTheDocument();
    expect(await screen.findByText('Шлюз до миграции')).toBeInTheDocument();
    expect(screen.queryByText('Биллинг')).not.toBeInTheDocument();
    expect(harness.store.getState().canvasSync.entries[CANVAS_ID]?.revision).toBe(9);
  });

  it('при 404 отката сообщает, что версия не найдена, и оставляет схему', async () => {
    const harness = await openScreen();
    harness.responders.set(`GET /canvases/${CANVAS_ID}/versions`, () =>
      jsonResponse(200, { items: [VERSION_ONE], nextCursor: null }),
    );
    const panel = await openVersions();

    fireEvent.click(await within(panel).findByRole('button', { name: 'Откатить к версии 1' }));
    fireEvent.click(within(panel).getByRole('button', { name: 'Откатить' }));

    expect(await screen.findByText('Версия не найдена.')).toBeInTheDocument();
    expect(screen.getByText('Биллинг')).toBeInTheDocument();
  });
});

const exportMocks = vi.hoisted(() => ({
  toPng: vi.fn<(node: HTMLElement, options?: object) => Promise<string>>(),
  toSvg: vi.fn<(node: HTMLElement, options?: object) => Promise<string>>(),
}));
vi.mock('html-to-image', () => exportMocks);

describe('экран Canvas: экспорт', () => {
  let downloads: { download: string; href: string }[] = [];

  beforeEach(() => {
    downloads = [];
    exportMocks.toPng.mockReset().mockResolvedValue('data:image/png;base64,AAAA');
    exportMocks.toSvg
      .mockReset()
      .mockResolvedValue('data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E');
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click(
      this: HTMLAnchorElement,
    ) {
      downloads.push({ download: this.download, href: this.href });
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('кнопка PNG снимает область всех узлов и скачивает файл с названием схемы', async () => {
    await openScreen();

    fireEvent.click(screen.getByRole('button', { name: 'Экспорт PNG' }));

    await waitFor(() => {
      expect(downloads).toEqual([
        { download: 'Платёжный контур.png', href: 'data:image/png;base64,AAAA' },
      ]);
    });
    expect(exportMocks.toSvg).not.toHaveBeenCalled();
    const [element, options] = exportMocks.toPng.mock.calls[0] ?? [];
    expect(element).toHaveClass('react-flow__viewport');
    expect(options).toMatchObject({
      width: expect.any(Number) as number,
      height: expect.any(Number) as number,
    });
  });

  it('кнопка SVG использует векторный снимок и расширение svg', async () => {
    await openScreen();

    fireEvent.click(screen.getByRole('button', { name: 'Экспорт SVG' }));

    await waitFor(() => {
      expect(downloads.map(({ download }) => download)).toEqual(['Платёжный контур.svg']);
    });
    expect(exportMocks.toPng).not.toHaveBeenCalled();
  });

  it('при сбое снимка показывает сообщение и ничего не скачивает', async () => {
    exportMocks.toPng.mockRejectedValue(new Error('canvas tainted'));
    await openScreen();

    fireEvent.click(screen.getByRole('button', { name: 'Экспорт PNG' }));

    expect(await screen.findByText('Не удалось сохранить изображение схемы.')).toBeInTheDocument();
    expect(downloads).toEqual([]);
  });

  it('отключает экспорт, пока на схеме нет узлов', async () => {
    renderScreen(makeView(1, makeDocument()));
    await screen.findByRole('group', { name: 'Экспорт' });

    expect(screen.getByRole('button', { name: 'Экспорт PNG' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Экспорт SVG' })).toBeDisabled();
  });
});

describe('экран Canvas: подписи как текст', () => {
  const PAYLOAD = '<img src=x onerror=alert(1)>';

  it('выводит подписи узлов, групп, связей и описание буквально, без разметки (свои и чужие changeset-ы)', async () => {
    const hostile = makeView(
      4,
      makeDocument(
        [
          makeNode(GATEWAY, { label: PAYLOAD, technology: PAYLOAD, description: PAYLOAD }),
          makeNode(BILLING, { label: 'Биллинг' }),
          makeGroup(BACKEND_GROUP, { label: PAYLOAD }),
        ],
        [makeEdge(GATEWAY_TO_BILLING, GATEWAY, BILLING, PAYLOAD)],
      ),
    );
    const harness = renderScreen(hostile);
    await screen.findByText('Биллинг');

    harness.serverEmits(
      'canvas.changed',
      canvasChangedEvent(
        makeChangeset(5, {
          upsertedNodes: [makeNode(ORDERS_DB, { kind: 'database', label: PAYLOAD })],
        }),
      ),
    );

    await waitFor(() => {
      expect(screen.getAllByText(PAYLOAD, { selector: '.ob-canvas-node__label' })).toHaveLength(2);
    });
    expect(screen.getAllByText(PAYLOAD)).toHaveLength(6);
    expect(document.querySelector('img')).toBeNull();
    expect(document.querySelector('[onerror]')).toBeNull();
  });

  it('выводит имя участника из присутствия буквально: в курсоре и на выделенном узле', async () => {
    const harness = await openScreen(undefined, [{ ...PEER, displayName: PAYLOAD }]);
    harness.serverEmits('cursor.moved', canvasCursorEvent(PEER_CONNECTION, 10, 10));
    harness.serverEmits('selection.changed', canvasSelectionEvent(PEER_CONNECTION, [GATEWAY]));

    expect(screen.getAllByText(PAYLOAD)).toHaveLength(2);
    expect(document.querySelector('img')).toBeNull();
  });
});
