import { createAppStore } from '../store/store';
import { createTestEnvironment, jsonResponse } from '../test/auth-fixtures';
import { uuid } from '../test/board-fixtures';
import {
  CANVAS_ID,
  GATEWAY,
  PROJECT_ID,
  makeDocument,
  makeNode,
  makeView,
} from '../test/canvas-fixtures';
import { canvasApi } from './canvas-api';

const VERSION_ID = uuid(300);
const version = {
  id: VERSION_ID,
  canvasId: CANVAS_ID,
  number: 1,
  label: 'Перед миграцией',
  revision: 4,
  createdBy: uuid(21),
  createdAt: '2026-12-01T10:00:00.000Z',
};
const view = makeView(4, makeDocument([makeNode(GATEWAY, { label: 'Шлюз' })]));

interface Recorded {
  readonly method: string;
  readonly url: string;
  readonly body: string;
}

function setup(respond: (request: Request) => Response) {
  const recorded: Recorded[] = [];
  const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const body = request.method === 'GET' ? '' : await request.text();
    recorded.push({ method: request.method, url: request.url, body });
    return respond(request);
  });
  const { environment } = createTestEnvironment(fetchFn);
  return { store: createAppStore(environment), recorded };
}

describe('canvas api', () => {
  it('reads a schema with its document and revision', async () => {
    const { store, recorded } = setup(() => jsonResponse(200, view));
    const result = await store.dispatch(canvasApi.endpoints.getCanvas.initiate(CANVAS_ID));
    expect(result.data).toEqual(view);
    expect(recorded[0]).toMatchObject({ method: 'GET' });
    expect(new URL(recorded[0]?.url ?? '').pathname).toBe(`/canvases/${CANVAS_ID}`);
  });

  it('reports a schema that breaks the contract as an error instead of passing it on', async () => {
    const { store } = setup(() => jsonResponse(200, { canvas: view.canvas }));
    const result = await store.dispatch(canvasApi.endpoints.getCanvas.initiate(CANVAS_ID));
    expect(result.error).toBeDefined();
    expect(result.data).toBeUndefined();
  });

  it('lists the canvases of a project by cursor page', async () => {
    const page = { items: [view.canvas], nextCursor: 'abc' };
    const { store, recorded } = setup(() => jsonResponse(200, page));
    const result = await store.dispatch(
      canvasApi.endpoints.listProjectCanvases.initiate({
        projectId: PROJECT_ID,
        cursor: 'xyz',
        limit: 20,
      }),
    );
    expect(result.data).toEqual(page);
    const url = new URL(recorded[0]?.url ?? '');
    expect(url.pathname).toBe(`/projects/${PROJECT_ID}/canvases`);
    expect(url.searchParams.get('cursor')).toBe('xyz');
    expect(url.searchParams.get('limit')).toBe('20');
  });

  it('creates a canvas with a POST of the request body', async () => {
    const { store, recorded } = setup(() => jsonResponse(201, view.canvas));
    const result = await store.dispatch(
      canvasApi.endpoints.createCanvas.initiate({
        projectId: PROJECT_ID,
        request: { name: 'Платёжный контур' },
      }),
    );
    expect(result.data).toEqual(view.canvas);
    expect(recorded[0]).toMatchObject({
      method: 'POST',
      body: JSON.stringify({ name: 'Платёжный контур' }),
    });
  });

  it('saves a version, lists versions and restores one', async () => {
    const { store, recorded } = setup((request) => {
      const path = new URL(request.url).pathname;
      if (path.endsWith('/restore')) return jsonResponse(200, view);
      if (request.method === 'POST') return jsonResponse(201, version);
      return jsonResponse(200, { items: [version], nextCursor: null });
    });
    const saved = await store.dispatch(
      canvasApi.endpoints.saveCanvasVersion.initiate({
        canvasId: CANVAS_ID,
        request: { label: 'Перед миграцией' },
      }),
    );
    const listed = await store.dispatch(
      canvasApi.endpoints.listCanvasVersions.initiate({ canvasId: CANVAS_ID }),
    );
    const restored = await store.dispatch(
      canvasApi.endpoints.restoreCanvasVersion.initiate({
        canvasId: CANVAS_ID,
        versionId: VERSION_ID,
      }),
    );
    expect(saved.data).toEqual(version);
    expect(listed.data?.items).toEqual([version]);
    expect(restored.data).toEqual(view);
    await vi.waitFor(() => {
      expect(recorded).toHaveLength(4);
    });
    expect(recorded.map(({ method, url }) => `${method} ${new URL(url).pathname}`)).toEqual([
      `POST /canvases/${CANVAS_ID}/versions`,
      `GET /canvases/${CANVAS_ID}/versions`,
      `POST /canvases/${CANVAS_ID}/versions/${VERSION_ID}/restore`,
      `GET /canvases/${CANVAS_ID}/versions`,
    ]);
  });

  it('refetches the version list after a version is saved', async () => {
    let saved = false;
    const { store, recorded } = setup((request) => {
      if (request.method === 'POST') {
        saved = true;
        return jsonResponse(201, version);
      }
      return jsonResponse(200, { items: saved ? [version] : [], nextCursor: null });
    });
    const subscription = store.dispatch(
      canvasApi.endpoints.listCanvasVersions.initiate({ canvasId: CANVAS_ID }),
    );
    expect((await subscription).data?.items).toEqual([]);
    await store.dispatch(
      canvasApi.endpoints.saveCanvasVersion.initiate({
        canvasId: CANVAS_ID,
        request: { label: 'Перед миграцией' },
      }),
    );
    await vi.waitFor(() => {
      expect(
        canvasApi.endpoints.listCanvasVersions.select({ canvasId: CANVAS_ID })(store.getState())
          .data?.items,
      ).toEqual([version]);
    });
    expect(recorded.filter(({ method }) => method === 'GET')).toHaveLength(2);
    subscription.unsubscribe();
  });
});
