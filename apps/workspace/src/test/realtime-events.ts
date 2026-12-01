import {
  REALTIME_SCHEMA_VERSION,
  type Card,
  type PresenceParticipant,
  type Room,
} from '@omniboard/contracts';
import { BOARD_ID } from './board-fixtures';

const v = REALTIME_SCHEMA_VERSION;

export const BOARD_ROOM: Room = { kind: 'board', id: BOARD_ID };

export const cardMovedEvent = (card: Card, boardId = BOARD_ID) => ({ v, boardId, card });
export const cardSignalEvent = (cardId: string, boardId = BOARD_ID) => ({ v, boardId, cardId });
export const presenceSnapshotEvent = (
  participants: readonly PresenceParticipant[],
  room: Room = BOARD_ROOM,
) => ({ v, room, participants });
export const presenceJoinedEvent = (participant: PresenceParticipant, room: Room = BOARD_ROOM) => ({
  v,
  room,
  participant,
});
export const presenceLeftEvent = (connectionId: string, room: Room = BOARD_ROOM) => ({
  v,
  room,
  connectionId,
});
export const cursorMovedEvent = (
  connectionId: string,
  x: number,
  y: number,
  cursorTtlMs = 5000,
  room: Room = BOARD_ROOM,
) => ({ v, room, connectionId, x, y, cursorTtlMs });
