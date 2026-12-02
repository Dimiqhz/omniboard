import {
  createSelector,
  createSlice,
  original,
  type Draft,
  type PayloadAction,
} from '@reduxjs/toolkit';
import type {
  CanvasChangeset,
  CanvasDocument,
  CanvasOperation,
  RealtimeErrorCode,
} from '@omniboard/contracts';
import { applyChangeset, EMPTY_CANVAS_DOCUMENT, overlayOperations } from './canvas-document';

/**
 * Maximum number of out-of-order changesets buffered while waiting for missing revisions; beyond it
 * the canvas is reread.
 */
export const CANVAS_BUFFER_LIMIT = 100;

/**
 * `loading`: no snapshot yet; `ready`: changesets apply in order and operations are accepted;
 * `syncing`: the canvas is being reread after a gap or disconnect, and changes are buffered.
 */
export type CanvasSyncPhase = 'loading' | 'ready' | 'syncing';

export type OperationRejectionCode = RealtimeErrorCode | 'connection_lost';

export type SnapshotFailure = 'forbidden' | 'not_found' | 'unavailable';

export interface OperationRejection {
  readonly opId: string;
  readonly code: OperationRejectionCode;
}

export interface CanvasSyncEntry {
  readonly phase: CanvasSyncPhase;
  readonly revision: number;
  readonly name: string | null;
  readonly document: CanvasDocument;
  readonly pending: readonly CanvasOperation[];
  readonly buffer: readonly CanvasChangeset[];
  readonly knownRevision: number;
  readonly snapshotFailure: SnapshotFailure | null;
  readonly lastRejection: OperationRejection | null;
}

export interface CanvasSyncState {
  readonly entries: Readonly<Record<string, CanvasSyncEntry>>;
}

export interface CanvasSyncRoot {
  readonly canvasSync: CanvasSyncState;
}

export interface CanvasSnapshot {
  readonly canvasId: string;
  readonly revision: number;
  readonly document: CanvasDocument;
}

const INITIAL_ENTRY: CanvasSyncEntry = {
  phase: 'loading',
  revision: 0,
  name: null,
  document: EMPTY_CANVAS_DOCUMENT,
  pending: [],
  buffer: [],
  knownRevision: 0,
  snapshotFailure: null,
  lastRejection: null,
};

const initialState: CanvasSyncState = { entries: {} };

function withoutOpId(pending: readonly CanvasOperation[], opId: string): CanvasOperation[] {
  return pending.filter((operation) => operation.opId !== opId);
}

function insertBuffered(
  buffer: readonly CanvasChangeset[],
  changeset: CanvasChangeset,
): readonly CanvasChangeset[] {
  if (buffer.some((buffered) => buffered.revision === changeset.revision)) return buffer;
  if (buffer.length >= CANVAS_BUFFER_LIMIT) return buffer;
  return [...buffer, changeset].sort((first, second) => first.revision - second.revision);
}

function applyNext(entry: CanvasSyncEntry, changeset: CanvasChangeset): CanvasSyncEntry {
  return {
    ...entry,
    revision: changeset.revision,
    document: applyChangeset(entry.document, changeset),
    pending: withoutOpId(entry.pending, changeset.opId),
  };
}

function drainBuffer(entry: CanvasSyncEntry): CanvasSyncEntry {
  let current = entry;
  let rest = entry.buffer.filter((changeset) => changeset.revision > entry.revision);
  while (rest[0] !== undefined && rest[0].revision === current.revision + 1) {
    current = applyNext(current, rest[0]);
    rest = rest.slice(1);
  }
  return { ...current, buffer: rest };
}

function receiveChangeset(entry: CanvasSyncEntry, changeset: CanvasChangeset): CanvasSyncEntry {
  const known = Math.max(entry.knownRevision, changeset.revision);
  if (entry.phase !== 'ready') {
    return { ...entry, knownRevision: known, buffer: insertBuffered(entry.buffer, changeset) };
  }
  if (changeset.revision <= entry.revision) return entry;
  if (changeset.revision === entry.revision + 1) {
    return drainBuffer({ ...applyNext(entry, changeset), knownRevision: known });
  }
  return { ...entry, knownRevision: known, buffer: insertBuffered(entry.buffer, changeset) };
}

function takeDocument(
  entry: CanvasSyncEntry,
  revision: number,
  document: CanvasDocument,
): CanvasSyncEntry {
  return drainBuffer({
    ...entry,
    phase: 'ready',
    revision,
    document,
    pending: [],
    knownRevision: Math.max(entry.knownRevision, revision),
    snapshotFailure: null,
  });
}

function isStale(entry: CanvasSyncEntry, revision: number): boolean {
  return entry.phase === 'ready' && revision < entry.revision;
}

function updateEntry(
  state: CanvasSyncState,
  canvasId: string,
  change: (entry: CanvasSyncEntry) => CanvasSyncEntry,
): CanvasSyncState {
  const entry = state.entries[canvasId];
  if (entry === undefined) return state;
  return { entries: { ...state.entries, [canvasId]: change(entry) } };
}

function plain(draft: Draft<CanvasSyncState>): CanvasSyncState {
  return original(draft);
}

function restart(entry: CanvasSyncEntry, keepBuffer: boolean): CanvasSyncEntry {
  return {
    ...entry,
    phase: entry.phase === 'ready' ? 'syncing' : entry.phase,
    pending: [],
    buffer: keepBuffer ? entry.buffer : [],
  };
}

export const canvasSyncSlice = createSlice({
  name: 'canvasSync',
  initialState,
  reducers: {
    canvasOpened: (draft, action: PayloadAction<string>) => {
      const state = plain(draft);
      if (state.entries[action.payload] !== undefined) return state;
      return { entries: { ...state.entries, [action.payload]: INITIAL_ENTRY } };
    },
    canvasClosed: (draft, action: PayloadAction<string>) => ({
      entries: Object.fromEntries(
        Object.entries(plain(draft).entries).filter(([canvasId]) => canvasId !== action.payload),
      ),
    }),
    snapshotLoaded: (draft, action: PayloadAction<CanvasSnapshot & { readonly name?: string }>) => {
      const { canvasId, revision, document, name } = action.payload;
      return updateEntry(plain(draft), canvasId, (entry) =>
        isStale(entry, revision)
          ? entry
          : { ...takeDocument(entry, revision, document), name: name ?? entry.name },
      );
    },
    snapshotFailed: (
      draft,
      action: PayloadAction<{ canvasId: string; failure: SnapshotFailure }>,
    ) =>
      updateEntry(plain(draft), action.payload.canvasId, (entry) => ({
        ...entry,
        snapshotFailure: action.payload.failure,
      })),
    changesetReceived: (draft, action: PayloadAction<CanvasChangeset>) =>
      updateEntry(plain(draft), action.payload.canvasId, (entry) =>
        receiveChangeset(entry, action.payload),
      ),
    documentReset: (draft, action: PayloadAction<CanvasSnapshot>) => {
      const { canvasId, revision, document } = action.payload;
      return updateEntry(plain(draft), canvasId, (entry) =>
        entry.phase === 'ready' && revision <= entry.revision
          ? entry
          : takeDocument(entry, revision, document),
      );
    },
    resyncStarted: (draft, action: PayloadAction<string>) =>
      updateEntry(plain(draft), action.payload, (entry) => restart(entry, true)),
    connectionLost: (draft, action: PayloadAction<string>) =>
      updateEntry(plain(draft), action.payload, (entry) => restart(entry, false)),
    operationSubmitted: (
      draft,
      action: PayloadAction<{ canvasId: string; operation: CanvasOperation }>,
    ) =>
      updateEntry(plain(draft), action.payload.canvasId, (entry) =>
        entry.phase !== 'ready' ||
        entry.pending.some(({ opId }) => opId === action.payload.operation.opId)
          ? entry
          : { ...entry, pending: [...entry.pending, action.payload.operation] },
      ),
    operationAcknowledged: (draft, action: PayloadAction<{ canvasId: string; revision: number }>) =>
      updateEntry(plain(draft), action.payload.canvasId, (entry) => ({
        ...entry,
        knownRevision: Math.max(entry.knownRevision, action.payload.revision),
      })),
    operationRejected: (
      draft,
      action: PayloadAction<{ canvasId: string; opId: string; code: OperationRejectionCode }>,
    ) =>
      updateEntry(plain(draft), action.payload.canvasId, (entry) => ({
        ...entry,
        pending: withoutOpId(entry.pending, action.payload.opId),
        lastRejection: { opId: action.payload.opId, code: action.payload.code },
      })),
  },
});

export const {
  canvasOpened,
  canvasClosed,
  snapshotLoaded,
  snapshotFailed,
  changesetReceived,
  documentReset,
  resyncStarted,
  connectionLost,
  operationSubmitted,
  operationAcknowledged,
  operationRejected,
} = canvasSyncSlice.actions;

/** Whether the server has issued a changeset that the client has not applied yet. */
export function hasRevisionGap(entry: CanvasSyncEntry): boolean {
  return (
    entry.phase === 'ready' && (entry.buffer.length > 0 || entry.knownRevision > entry.revision)
  );
}

export function selectCanvasEntry(state: CanvasSyncRoot, canvasId: string): CanvasSyncEntry | null {
  return state.canvasSync.entries[canvasId] ?? null;
}

const selectConfirmedDocument = (state: CanvasSyncRoot, canvasId: string): CanvasDocument =>
  state.canvasSync.entries[canvasId]?.document ?? EMPTY_CANVAS_DOCUMENT;

const NO_OPERATIONS: readonly CanvasOperation[] = [];

const selectPendingOperations = (state: CanvasSyncRoot, canvasId: string) =>
  state.canvasSync.entries[canvasId]?.pending ?? NO_OPERATIONS;

/** The displayed document: confirmed state plus pending operations. */
export const selectCanvasDocument = createSelector(
  [selectConfirmedDocument, selectPendingOperations],
  overlayOperations,
);
