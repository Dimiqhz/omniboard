import { createSelector, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { PresenceParticipant } from '@omniboard/contracts';

export interface CanvasCursor {
  readonly x: number;
  readonly y: number;
}

export interface PresenceRoomState {
  participants: Record<string, PresenceParticipant>;
  cursors: Record<string, CanvasCursor>;
  selections: Record<string, readonly string[]>;
}

export interface PresenceState {
  rooms: Record<string, PresenceRoomState>;
}

export interface PresenceRoot {
  readonly presence: PresenceState;
}

export interface CanvasPeer {
  readonly connectionId: string;
  readonly userId: string;
  readonly displayName: string;
  readonly cursor: CanvasCursor | null;
  readonly selectedNodeIds: readonly string[];
}

const initialState: PresenceState = { rooms: {} };

function roomOf(state: PresenceState, canvasId: string): PresenceRoomState {
  return (state.rooms[canvasId] ??= { participants: {}, cursors: {}, selections: {} });
}

function without<Value>(
  record: Readonly<Record<string, Value>>,
  key: string,
): Record<string, Value> {
  return Object.fromEntries(Object.entries(record).filter(([entryKey]) => entryKey !== key));
}

function forget(room: PresenceRoomState, connectionId: string): void {
  room.participants = without(room.participants, connectionId);
  room.cursors = without(room.cursors, connectionId);
  room.selections = without(room.selections, connectionId);
}

export const presenceSlice = createSlice({
  name: 'presence',
  initialState,
  reducers: {
    presenceSnapshotReceived: (
      state,
      action: PayloadAction<{ canvasId: string; participants: readonly PresenceParticipant[] }>,
    ) => {
      const room = roomOf(state, action.payload.canvasId);
      const present = new Set(action.payload.participants.map(({ connectionId }) => connectionId));
      for (const connectionId of Object.keys(room.participants)) {
        if (!present.has(connectionId)) forget(room, connectionId);
      }
      for (const participant of action.payload.participants) {
        room.participants[participant.connectionId] = participant;
      }
    },
    participantJoined: (
      state,
      action: PayloadAction<{ canvasId: string; participant: PresenceParticipant }>,
    ) => {
      const { canvasId, participant } = action.payload;
      roomOf(state, canvasId).participants[participant.connectionId] = participant;
    },
    participantLeft: (state, action: PayloadAction<{ canvasId: string; connectionId: string }>) => {
      const room = state.rooms[action.payload.canvasId];
      if (room !== undefined) forget(room, action.payload.connectionId);
    },
    cursorMoved: (
      state,
      action: PayloadAction<{ canvasId: string; connectionId: string; x: number; y: number }>,
    ) => {
      const { canvasId, connectionId, x, y } = action.payload;
      const room = roomOf(state, canvasId);
      if (room.participants[connectionId] !== undefined) room.cursors[connectionId] = { x, y };
    },
    cursorExpired: (state, action: PayloadAction<{ canvasId: string; connectionId: string }>) => {
      const room = state.rooms[action.payload.canvasId];
      if (room !== undefined) room.cursors = without(room.cursors, action.payload.connectionId);
    },
    selectionChanged: (
      state,
      action: PayloadAction<{ canvasId: string; connectionId: string; nodeIds: readonly string[] }>,
    ) => {
      const { canvasId, connectionId, nodeIds } = action.payload;
      const room = roomOf(state, canvasId);
      if (room.participants[connectionId] === undefined) return;
      if (nodeIds.length === 0) room.selections = without(room.selections, connectionId);
      else room.selections[connectionId] = nodeIds;
    },
    presenceCleared: (state, action: PayloadAction<string>) => {
      state.rooms = without(state.rooms, action.payload);
    },
  },
});

export const {
  presenceSnapshotReceived,
  participantJoined,
  participantLeft,
  cursorMoved,
  cursorExpired,
  selectionChanged,
  presenceCleared,
} = presenceSlice.actions;

const NO_ROOM: PresenceRoomState = { participants: {}, cursors: {}, selections: {} };

const selectRoom = (state: PresenceRoot, canvasId: string): PresenceRoomState =>
  state.presence.rooms[canvasId] ?? NO_ROOM;

/**
 * Canvas participants with their cursors and selections; names come from the server, not from
 * client events.
 */
export const selectCanvasPeers = createSelector([selectRoom], (room): readonly CanvasPeer[] =>
  Object.values(room.participants).map(({ connectionId, userId, displayName }) => ({
    connectionId,
    userId,
    displayName,
    cursor: room.cursors[connectionId] ?? null,
    selectedNodeIds: room.selections[connectionId] ?? [],
  })),
);
