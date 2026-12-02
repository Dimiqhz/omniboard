import { isAnyOf, type Middleware, type ThunkDispatch, type UnknownAction } from '@reduxjs/toolkit';
import {
  serverEventSchemas,
  type CanvasOperation,
  type RealtimeErrorCode,
  type Room,
} from '@omniboard/contracts';
import type { RealtimeClient, RealtimeMessage, ServerMessage } from '../realtime/realtime-client';
import { canvasApi } from './canvas-api';
import {
  canvasClosed,
  canvasOpened,
  changesetReceived,
  connectionLost,
  documentReset,
  hasRevisionGap,
  operationAcknowledged,
  operationRejected,
  operationSubmitted,
  resyncStarted,
  snapshotFailed,
  snapshotLoaded,
  type CanvasSyncRoot,
  type SnapshotFailure,
} from './canvas-sync.slice';
import {
  cursorExpired,
  cursorMoved,
  participantJoined,
  participantLeft,
  presenceCleared,
  presenceSnapshotReceived,
  selectionChanged,
} from './presence.slice';

/**
 * Time to wait for a missing changeset before rereading the canvas, in milliseconds; also the delay
 * between read retries.
 */
export const CANVAS_GAP_TIMEOUT_MS = 3000;

/**
 * Time to wait for the server to answer a room join before treating the read as failed, in
 * milliseconds.
 */
export const CANVAS_JOIN_TIMEOUT_MS = 5000;

/**
 * Operations sent per window; the gateway allows 20 per 1000 ms per connection, and the margin
 * absorbs network jitter.
 */
export const CANVAS_SENDS_PER_WINDOW = 15;

export const CANVAS_SEND_WINDOW_MS = 1000;

type SyncDispatch = ThunkDispatch<CanvasSyncRoot, unknown, UnknownAction>;
type Timer = ReturnType<typeof setTimeout>;

export interface CanvasSyncMiddlewareOptions {
  readonly getClient: () => RealtimeClient | null;
}

const gapRelevant = isAnyOf(
  changesetReceived,
  operationAcknowledged,
  snapshotLoaded,
  documentReset,
);

function failureOf(error: unknown): SnapshotFailure {
  const status =
    typeof error === 'object' && error !== null && 'status' in error ? error.status : null;
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  return 'unavailable';
}

function failureOfJoin(code: RealtimeErrorCode): SnapshotFailure {
  if (code === 'forbidden') return 'forbidden';
  if (code === 'not_found') return 'not_found';
  return 'unavailable';
}

function revisionOfAck(data: unknown): number | null {
  if (typeof data !== 'object' || data === null || !('revision' in data)) return null;
  return typeof data.revision === 'number' ? data.revision : null;
}

function canvasRoom(canvasId: string): Room {
  return { kind: 'canvas', id: canvasId };
}

/**
 * Connects the store to Socket.IO and REST for open canvases (`canvasOpened` … `canvasClosed`):
 * room join, snapshot, changesets, resets, presence and operation sending. A changeset still
 * missing after `CANVAS_GAP_TIMEOUT_MS` causes a reread.
 */
export function createCanvasSyncMiddleware({
  getClient,
}: CanvasSyncMiddlewareOptions): Middleware<object, CanvasSyncRoot, SyncDispatch> {
  return (store) => {
    const rereads = new Map<string, 'running' | 'again'>();
    const gapTimers = new Map<string, Timer>();
    const retryTimers = new Map<string, Timer>();
    const cursorTimers = new Map<string, Timer>();
    const sendQueue: { canvasId: string; operation: CanvasOperation }[] = [];
    const sentAtMs: number[] = [];
    let drainTimer: Timer | undefined;
    let unsubscribe: (() => void) | null = null;

    const entryOf = (canvasId: string) => store.getState().canvasSync.entries[canvasId];
    const openIds = () => Object.keys(store.getState().canvasSync.entries);
    const cursorKey = (canvasId: string, connectionId: string) => `${canvasId}/${connectionId}`;

    const clearTimer = (timers: Map<string, Timer>, key: string) => {
      clearTimeout(timers.get(key));
      timers.delete(key);
    };

    const clearCursorTimers = (canvasId: string) => {
      for (const key of [...cursorTimers.keys()]) {
        if (key.startsWith(`${canvasId}/`)) clearTimer(cursorTimers, key);
      }
    };

    const enterRoom = async (
      client: RealtimeClient,
      canvasId: string,
    ): Promise<SnapshotFailure | null> => {
      let timer: Timer | undefined;
      const expired = new Promise<'expired'>((resolve) => {
        timer = setTimeout(() => {
          resolve('expired');
        }, CANVAS_JOIN_TIMEOUT_MS);
      });
      try {
        const ack = await Promise.race([
          client.joinRoomAcknowledged(canvasRoom(canvasId)).catch(() => 'expired' as const),
          expired,
        ]);
        if (ack === 'expired') return 'unavailable';
        if (!ack.ok) return failureOfJoin(ack.error.code);
        const snapshot = serverEventSchemas['presence.snapshot'].safeParse(ack.data);
        if (snapshot.success && entryOf(canvasId) !== undefined) {
          store.dispatch(
            presenceSnapshotReceived({ canvasId, participants: snapshot.data.participants }),
          );
        }
        return null;
      } finally {
        clearTimeout(timer);
      }
    };

    const rejectSnapshot = (canvasId: string, failure: SnapshotFailure) => {
      if (entryOf(canvasId) === undefined) return;
      store.dispatch(snapshotFailed({ canvasId, failure }));
      if (failure !== 'unavailable') return;
      retryTimers.set(
        canvasId,
        setTimeout(() => {
          retryTimers.delete(canvasId);
          void reread(canvasId);
        }, CANVAS_GAP_TIMEOUT_MS),
      );
    };

    const reread = async (canvasId: string): Promise<void> => {
      if (rereads.has(canvasId)) {
        rereads.set(canvasId, 'again');
        return;
      }
      rereads.set(canvasId, 'running');
      clearTimer(retryTimers, canvasId);
      store.dispatch(resyncStarted(canvasId));
      try {
        const client = getClient();
        const joinFailure = client === null ? null : await enterRoom(client, canvasId);
        if (joinFailure !== null) {
          rejectSnapshot(canvasId, joinFailure);
          return;
        }
        const view = await store
          .dispatch(
            canvasApi.endpoints.getCanvas.initiate(canvasId, {
              forceRefetch: true,
              subscribe: false,
            }),
          )
          .unwrap();
        if (entryOf(canvasId) !== undefined) {
          store.dispatch(
            snapshotLoaded({
              canvasId,
              revision: view.canvas.revision,
              name: view.canvas.name,
              document: view.document,
            }),
          );
        }
      } catch (error) {
        rejectSnapshot(canvasId, failureOf(error));
      } finally {
        const isRequestedAgain = rereads.get(canvasId) === 'again';
        rereads.delete(canvasId);
        if (isRequestedAgain && entryOf(canvasId) !== undefined) void reread(canvasId);
      }
    };

    const watchGap = (canvasId: string) => {
      const entry = entryOf(canvasId);
      if (entry === undefined || !hasRevisionGap(entry)) {
        clearTimer(gapTimers, canvasId);
        return;
      }
      if (gapTimers.has(canvasId)) return;
      gapTimers.set(
        canvasId,
        setTimeout(() => {
          gapTimers.delete(canvasId);
          const current = entryOf(canvasId);
          if (current !== undefined && hasRevisionGap(current)) void reread(canvasId);
        }, CANVAS_GAP_TIMEOUT_MS),
      );
    };

    const showCursor = (canvasId: string, connectionId: string, ttlMs: number) => {
      const key = cursorKey(canvasId, connectionId);
      clearTimer(cursorTimers, key);
      cursorTimers.set(
        key,
        setTimeout(() => {
          cursorTimers.delete(key);
          store.dispatch(cursorExpired({ canvasId, connectionId }));
        }, ttlMs),
      );
    };

    const handlePresence = (message: ServerMessage) => {
      switch (message.name) {
        case 'presence.joined': {
          const { room, participant } = message.payload;
          if (room.kind === 'canvas' && entryOf(room.id) !== undefined) {
            store.dispatch(participantJoined({ canvasId: room.id, participant }));
          }
          return;
        }
        case 'presence.left': {
          const { room, connectionId } = message.payload;
          if (room.kind !== 'canvas' || entryOf(room.id) === undefined) return;
          clearTimer(cursorTimers, cursorKey(room.id, connectionId));
          store.dispatch(participantLeft({ canvasId: room.id, connectionId }));
          return;
        }
        case 'cursor.moved': {
          const { room, connectionId, x, y, cursorTtlMs } = message.payload;
          if (room.kind !== 'canvas' || entryOf(room.id) === undefined) return;
          store.dispatch(cursorMoved({ canvasId: room.id, connectionId, x, y }));
          showCursor(room.id, connectionId, cursorTtlMs);
          return;
        }
        case 'selection.changed': {
          const { room, connectionId, nodeIds } = message.payload;
          if (room.kind === 'canvas' && entryOf(room.id) !== undefined) {
            store.dispatch(selectionChanged({ canvasId: room.id, connectionId, nodeIds }));
          }
          return;
        }
        default:
          return;
      }
    };

    const handleMessage = (message: RealtimeMessage) => {
      if (message.kind === 'connected') {
        for (const canvasId of openIds()) void reread(canvasId);
        return;
      }
      if (message.kind === 'disconnected') {
        for (const canvasId of openIds()) {
          clearTimer(gapTimers, canvasId);
          clearCursorTimers(canvasId);
          store.dispatch(connectionLost(canvasId));
          store.dispatch(presenceCleared(canvasId));
        }
        return;
      }
      if (message.name === 'canvas.changed') {
        if (entryOf(message.payload.changeset.canvasId) !== undefined) {
          store.dispatch(changesetReceived(message.payload.changeset));
        }
        return;
      }
      if (message.name === 'canvas.reset') {
        const { canvasId, revision, document } = message.payload;
        if (entryOf(canvasId) !== undefined) {
          store.dispatch(documentReset({ canvasId, revision, document }));
        }
        return;
      }
      handlePresence(message);
    };

    const open = (canvasId: string) => {
      const client = getClient();
      if (client === null) {
        void reread(canvasId);
        return;
      }
      unsubscribe ??= client.subscribe(handleMessage);
      const wasConnected = client.isConnected();
      client.start();
      if (wasConnected) void reread(canvasId);
    };

    const close = (canvasId: string) => {
      clearTimer(gapTimers, canvasId);
      clearTimer(retryTimers, canvasId);
      clearCursorTimers(canvasId);
      store.dispatch(presenceCleared(canvasId));
      const client = getClient();
      if (client?.isConnected() === true) client.leaveRoom(canvasRoom(canvasId));
      if (openIds().length === 0) {
        unsubscribe?.();
        unsubscribe = null;
      }
    };

    const transmit = (canvasId: string, operation: CanvasOperation) => {
      const { opId } = operation;
      if (entryOf(canvasId)?.pending.some((pending) => pending.opId === opId) !== true) return;
      const client = getClient();
      if (client === null) {
        store.dispatch(operationRejected({ canvasId, opId, code: 'connection_lost' }));
        return;
      }
      client.sendCanvasOperation(canvasId, operation).then(
        (ack) => {
          if (entryOf(canvasId) === undefined) return;
          if (!ack.ok) {
            store.dispatch(operationRejected({ canvasId, opId, code: ack.error.code }));
            return;
          }
          const revision = revisionOfAck(ack.data);
          if (revision !== null) store.dispatch(operationAcknowledged({ canvasId, revision }));
        },
        () => {
          if (entryOf(canvasId) !== undefined) {
            store.dispatch(operationRejected({ canvasId, opId, code: 'connection_lost' }));
          }
        },
      );
    };

    const drainSendQueue = () => {
      drainTimer = undefined;
      const nowMs = Date.now();
      while (sentAtMs.length > 0 && nowMs - (sentAtMs[0] ?? nowMs) >= CANVAS_SEND_WINDOW_MS) {
        sentAtMs.shift();
      }
      for (let next = sendQueue.shift(); next !== undefined; next = sendQueue.shift()) {
        if (sentAtMs.length >= CANVAS_SENDS_PER_WINDOW) {
          sendQueue.unshift(next);
          drainTimer = setTimeout(
            drainSendQueue,
            (sentAtMs[0] ?? nowMs) + CANVAS_SEND_WINDOW_MS - nowMs,
          );
          return;
        }
        sentAtMs.push(nowMs);
        transmit(next.canvasId, next.operation);
      }
    };

    const send = (canvasId: string, operation: CanvasOperation) => {
      sendQueue.push({ canvasId, operation });
      if (drainTimer === undefined) drainSendQueue();
    };

    return (next) => (action) => {
      const result = next(action);
      if (canvasOpened.match(action)) open(action.payload);
      else if (canvasClosed.match(action)) close(action.payload);
      else if (operationSubmitted.match(action)) {
        send(action.payload.canvasId, action.payload.operation);
      } else if (gapRelevant(action)) {
        watchGap(action.payload.canvasId);
      }
      return result;
    };
  };
}
