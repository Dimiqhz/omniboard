import {
  REALTIME_SCHEMA_VERSION,
  type CanvasChangeset,
  type CanvasDocument,
  type CanvasEdge,
  type CanvasNode,
  type CanvasView,
  type PresenceParticipant,
  type Room,
} from '@omniboard/contracts';
import { createRealtimeClient, type RealtimeClient } from '../realtime/realtime-client';
import { createAppStore } from '../store/store';
import { jsonResponse, createTestEnvironment } from './auth-fixtures';
import { uuid } from './board-fixtures';
import { createFakeConnection } from './fake-socket';

const v = REALTIME_SCHEMA_VERSION;
const TIMESTAMP = '2026-12-01T10:00:00.000Z';

export const CANVAS_ID = uuid(100);
export const OTHER_CANVAS_ID = uuid(101);
export const PROJECT_ID = uuid(2);
export const ACTOR_ID = uuid(21);
export const CANVAS_ROOM: Room = { kind: 'canvas', id: CANVAS_ID };

export const GATEWAY = uuid(110);
export const BILLING = uuid(111);
export const ORDERS_DB = uuid(112);
export const BACKEND_GROUP = uuid(113);
export const GATEWAY_TO_BILLING = uuid(120);

export function makeNode(id: string, overrides: Partial<CanvasNode> = {}): CanvasNode {
  return {
    id,
    kind: 'service',
    position: { x: 0, y: 0 },
    size: null,
    label: 'Сервис',
    description: '',
    technology: '',
    parentId: null,
    ...overrides,
  };
}

export function makeGroup(id: string, overrides: Partial<CanvasNode> = {}): CanvasNode {
  return makeNode(id, { kind: 'group', size: { width: 400, height: 300 }, ...overrides });
}

export function makeEdge(id: string, source: string, target: string, label = ''): CanvasEdge {
  return { id, source, target, label };
}

export function makeDocument(nodes: CanvasNode[] = [], edges: CanvasEdge[] = []): CanvasDocument {
  return { nodes, edges };
}

export function makeView(
  revision: number,
  document: CanvasDocument,
  canvasId = CANVAS_ID,
): CanvasView {
  return {
    canvas: {
      id: canvasId,
      projectId: PROJECT_ID,
      name: 'Платёжный контур',
      revision,
      createdAt: TIMESTAMP,
      updatedAt: TIMESTAMP,
    },
    document,
  };
}

export function opId(n: number): string {
  return uuid(900 + n);
}

export interface ChangesetParts {
  readonly upsertedNodes?: CanvasNode[];
  readonly upsertedEdges?: CanvasEdge[];
  readonly removedNodeIds?: string[];
  readonly removedEdgeIds?: string[];
  readonly opId?: string;
  readonly actorId?: string;
  readonly canvasId?: string;
}

export function makeChangeset(revision: number, parts: ChangesetParts = {}): CanvasChangeset {
  return {
    canvasId: parts.canvasId ?? CANVAS_ID,
    revision,
    opId: parts.opId ?? opId(revision),
    actorId: parts.actorId ?? ACTOR_ID,
    upsertedNodes: parts.upsertedNodes ?? [],
    upsertedEdges: parts.upsertedEdges ?? [],
    removedNodeIds: parts.removedNodeIds ?? [],
    removedEdgeIds: parts.removedEdgeIds ?? [],
  };
}

export const canvasChangedEvent = (changeset: CanvasChangeset) => ({ v, changeset });

export const canvasResetEvent = (
  revision: number,
  document: CanvasDocument,
  canvasId = CANVAS_ID,
) => ({ v, canvasId, revision, document });

export const canvasPresenceSnapshotEvent = (
  participants: readonly PresenceParticipant[],
  room: Room = CANVAS_ROOM,
) => ({ v, room, participants });

export const canvasJoinAck = (
  participants: readonly PresenceParticipant[],
  room: Room = CANVAS_ROOM,
) => ({ ok: true, data: canvasPresenceSnapshotEvent(participants, room) });

export const canvasPresenceJoinedEvent = (
  participant: PresenceParticipant,
  room: Room = CANVAS_ROOM,
) => ({ v, room, participant });

export const canvasPresenceLeftEvent = (connectionId: string, room: Room = CANVAS_ROOM) => ({
  v,
  room,
  connectionId,
});

export const canvasCursorEvent = (
  connectionId: string,
  x: number,
  y: number,
  cursorTtlMs = 5000,
  room: Room = CANVAS_ROOM,
) => ({ v, room, connectionId, x, y, cursorTtlMs });

export const canvasSelectionEvent = (
  connectionId: string,
  nodeIds: readonly string[],
  room: Room = CANVAS_ROOM,
) => ({ v, room, connectionId, nodeIds });

export interface CanvasRead {
  readonly path: string;
  readonly joinsBefore: number;
}

/**
 * Fake canvas API: `GET /canvases/:id` returns the current snapshot, replaceable with `serve` or
 * made to fail with `failWith`. Each read records how many `room.join` messages preceded it.
 */
export function createCanvasServer(countJoins: () => number) {
  const reads: CanvasRead[] = [];
  const snapshots = new Map<string, CanvasView>();
  let failure: number | null = null;
  const fetchFn = vi.fn<typeof fetch>((input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const path = new URL(request.url).pathname;
    reads.push({ path, joinsBefore: countJoins() });
    const canvasId = /^\/canvases\/([^/]+)$/.exec(path)?.[1];
    if (failure !== null) return Promise.resolve(jsonResponse(failure, {}));
    const view = canvasId === undefined ? undefined : snapshots.get(canvasId);
    return Promise.resolve(view === undefined ? jsonResponse(404, {}) : jsonResponse(200, view));
  });
  return {
    fetchFn,
    reads,
    serve: (view: CanvasView) => {
      snapshots.set(view.canvas.id, view);
    },
    failWith: (status: number | null) => {
      failure = status;
    },
    ...createTestEnvironment(fetchFn),
  };
}

/**
 * Store with real slices, middleware and `RealtimeClient` over a fake socket and API. Joins are
 * acknowledged at once unless `holdJoinAcks(true)` was called, with the participants set in
 * `joinsAnswerWith`.
 */
export function createCanvasHarness(initial: CanvasView = makeView(0, makeDocument())) {
  const connection = createFakeConnection();
  const server = createCanvasServer(() => connection.socket.ackedOf('room.join').length);
  server.serve(initial);
  const room = { participants: [] as readonly PresenceParticipant[], isHeld: false };
  connection.socket.autoRespond = (intent) => {
    if (intent.event === 'room.join' && !room.isHeld) {
      intent.respond(canvasJoinAck(room.participants));
    }
  };
  let client: RealtimeClient | null = null;
  const store = createAppStore(server.environment, () => client);
  client = createRealtimeClient({
    url: server.environment.apiOrigin,
    getAccessToken: () => 'token',
    refreshAccess: () => Promise.resolve(true),
    connect: connection.connector,
  });
  return {
    ...connection,
    ...server,
    store,
    client,
    joinsAnswerWith: (participants: readonly PresenceParticipant[]) => {
      room.participants = participants;
    },
    holdJoinAcks: (isHeld: boolean) => {
      room.isHeld = isHeld;
    },
  };
}

export type CanvasHarness = ReturnType<typeof createCanvasHarness>;
