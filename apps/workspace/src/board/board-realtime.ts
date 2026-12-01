import {
  CURSOR_COORDINATE_LIMIT,
  type Card,
  type PresenceParticipant,
  type Room,
} from '@omniboard/contracts';
import { createLatestThrottle } from '../realtime/latest-throttle';
import { createObservableValue, type ReadableValue } from '../realtime/observable-value';
import type { RealtimeClient, RealtimeMessage } from '../realtime/realtime-client';
import type { PresenceUser } from '../shared/ui/presence-stack';
import type { AppDispatch } from '../store/store';
import { boardApi } from './board-api';
import { applyRemoteCard, type RemoteCardOutcome } from './board-state';

/**
 * Matches the server limit (`CURSOR_THROTTLE_MS` in the API), which does not broadcast more often.
 */
export const CURSOR_SEND_INTERVAL_MS = 50;
/** A burst of signals, such as a card import, is coalesced into one board refetch. */
export const SIGNAL_COALESCE_MS = 150;

export interface RemoteCursor {
  readonly connectionId: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
}

export interface BoardRealtime {
  /** People on the board, one entry per person even with several tabs open. */
  readonly presence: ReadableValue<readonly PresenceUser[]>;
  /** Other participants' cursors; a cursor disappears after a long time without movement. */
  readonly cursors: ReadableValue<readonly RemoteCursor[]>;
  /** Sends your pointer position in board workspace coordinates, at most once every 50 ms. */
  readonly moveCursor: (x: number, y: number) => void;
  /** Subscribes to events and joins the board room. Creating the object has no side effects. */
  readonly start: () => void;
  /** Reverses `start`: leaves the room and removes the subscription and timers. */
  readonly dispose: () => void;
}

export interface BoardRealtimeDeps {
  readonly boardId: string;
  readonly client: RealtimeClient;
  readonly dispatch: AppDispatch;
}

function clampCoordinate(value: number): number {
  return Math.max(-CURSOR_COORDINATE_LIMIT, Math.min(CURSOR_COORDINATE_LIMIT, value));
}

function toPresenceUsers(participants: Iterable<PresenceParticipant>): PresenceUser[] {
  const byUserId = new Map<string, PresenceUser>();
  for (const { userId, displayName } of participants) {
    if (!byUserId.has(userId)) byUserId.set(userId, { id: userId, name: displayName });
  }
  return [...byUserId.values()];
}

/**
 * Syncs one board with the server: room membership, others' moves into the RTK Query cache, change
 * signals, presence and cursors. Cursors are kept outside Redux and page state, so movement
 * re-renders only the cursor layer.
 */
export function createBoardRealtime({
  boardId,
  client,
  dispatch,
}: BoardRealtimeDeps): BoardRealtime {
  const room: Room = { kind: 'board', id: boardId };
  const participants = new Map<string, PresenceParticipant>();
  const cursors = new Map<string, RemoteCursor>();
  const cursorTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const presence = createObservableValue<readonly PresenceUser[]>([]);
  const cursorList = createObservableValue<readonly RemoteCursor[]>([]);
  let refetchTimer: ReturnType<typeof setTimeout> | undefined;
  let hasJoined = false;

  const isThisBoard = (target: Room) => target.kind === 'board' && target.id === boardId;
  const publishPresence = () => {
    presence.set(toPresenceUsers(participants.values()));
  };
  const publishCursors = () => {
    cursorList.set([...cursors.values()]);
  };

  const removeCursor = (connectionId: string) => {
    clearTimeout(cursorTimers.get(connectionId));
    cursorTimers.delete(connectionId);
    if (cursors.delete(connectionId)) publishCursors();
  };

  const scheduleRefetch = () => {
    refetchTimer ??= setTimeout(() => {
      refetchTimer = undefined;
      dispatch(boardApi.util.invalidateTags([{ type: 'Board', id: boardId }]));
    }, SIGNAL_COALESCE_MS);
  };

  const clearPeers = () => {
    participants.clear();
    for (const connectionId of [...cursors.keys()]) removeCursor(connectionId);
    publishPresence();
  };

  const showCursor = (connectionId: string, x: number, y: number, ttlMs: number) => {
    const participant = participants.get(connectionId);
    if (participant === undefined) return;
    clearTimeout(cursorTimers.get(connectionId));
    cursorTimers.set(
      connectionId,
      setTimeout(() => {
        removeCursor(connectionId);
      }, ttlMs),
    );
    cursors.set(connectionId, { connectionId, name: participant.displayName, x, y });
    publishCursors();
  };

  const applyRemoteMove = (card: Card) => {
    const outcomes: RemoteCardOutcome[] = [];
    dispatch(
      boardApi.util.updateQueryData('getBoard', boardId, (draft) => {
        outcomes.push(applyRemoteCard(draft, card));
      }),
    );
    if (outcomes.includes('unknown-column')) scheduleRefetch();
  };

  const onConnected = () => {
    if (hasJoined) scheduleRefetch();
    hasJoined = true;
    client.joinRoom(room);
  };

  const handle = (message: RealtimeMessage) => {
    if (message.kind === 'connected') {
      onConnected();
      return;
    }
    if (message.kind === 'disconnected') {
      clearPeers();
      return;
    }
    switch (message.name) {
      case 'card.moved':
        if (message.payload.boardId === boardId) applyRemoteMove(message.payload.card);
        return;
      case 'card.created':
      case 'card.updated':
      case 'card.deleted':
      case 'column.created':
      case 'column.updated':
      case 'column.deleted':
      case 'board.renamed':
      case 'board.deleted':
        if (message.payload.boardId === boardId) scheduleRefetch();
        return;
      case 'presence.snapshot':
        if (!isThisBoard(message.payload.room)) return;
        participants.clear();
        for (const participant of message.payload.participants) {
          participants.set(participant.connectionId, participant);
        }
        for (const connectionId of [...cursors.keys()]) {
          if (!participants.has(connectionId)) removeCursor(connectionId);
        }
        publishPresence();
        return;
      case 'presence.joined':
        if (!isThisBoard(message.payload.room)) return;
        participants.set(message.payload.participant.connectionId, message.payload.participant);
        publishPresence();
        return;
      case 'presence.left':
        if (!isThisBoard(message.payload.room)) return;
        participants.delete(message.payload.connectionId);
        removeCursor(message.payload.connectionId);
        publishPresence();
        return;
      case 'cursor.moved': {
        const { room: target, connectionId, x, y, cursorTtlMs } = message.payload;
        if (isThisBoard(target)) showCursor(connectionId, x, y, cursorTtlMs);
        return;
      }
      case 'session.closed':
        return;
    }
  };

  const cursorThrottle = createLatestThrottle<{ readonly x: number; readonly y: number }>(
    ({ x, y }) => {
      client.sendCursor(room, x, y);
    },
    CURSOR_SEND_INTERVAL_MS,
  );

  let unsubscribe: (() => void) | undefined;

  return {
    presence,
    cursors: cursorList,
    start() {
      if (unsubscribe !== undefined) return;
      unsubscribe = client.subscribe(handle);
      const wasConnected = client.isConnected();
      client.start();
      if (wasConnected) onConnected();
    },
    moveCursor(x, y) {
      if (participants.size < 2 || !Number.isFinite(x) || !Number.isFinite(y)) return;
      cursorThrottle.submit({ x: clampCoordinate(x), y: clampCoordinate(y) });
    },
    dispose() {
      unsubscribe?.();
      unsubscribe = undefined;
      cursorThrottle.cancel();
      clearTimeout(refetchTimer);
      refetchTimer = undefined;
      clearPeers();
      if (client.isConnected()) client.leaveRoom(room);
    },
  };
}
