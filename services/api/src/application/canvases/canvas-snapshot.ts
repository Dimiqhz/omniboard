import type { Canvas } from '../../domain/canvas/canvas.js';
import {
  CANVAS_VERSION_LABEL_MAX_LENGTH,
  MAX_CANVAS_VERSIONS,
} from '../../domain/canvas/canvas-limits.js';
import { LimitExceededError } from '../../domain/errors/limit-exceeded.error.js';
import { normalizeName } from '../../domain/name/normalize-name.js';
import type { CanvasVersionRecord, CanvasVersionRepository } from '../canvas-unit-of-work.port.js';

const MAX_AUTOMATIC_CANVAS_VERSIONS = 20;

export interface SnapshotInput {
  readonly id: string;
  readonly label: string;
  readonly automatic: boolean;
  readonly actorId: string;
  readonly now: Date;
}

/**
 * Saves the current document and revision as the next version; the caller must hold the canvas row
 * lock. Manual versions beyond `MAX_CANVAS_VERSIONS` are refused, while automatic ones have a
 * separate budget and evict the oldest automatic version.
 */
export async function snapshotCanvas(
  versions: CanvasVersionRepository,
  canvas: Canvas,
  input: SnapshotInput,
): Promise<CanvasVersionRecord> {
  await makeRoom(versions, canvas.id, input.automatic);
  const version: CanvasVersionRecord = {
    id: input.id,
    canvasId: canvas.id,
    number: (await versions.lastNumber(canvas.id)) + 1,
    label: normalizeName(input.label, CANVAS_VERSION_LABEL_MAX_LENGTH, 'Version label'),
    revision: canvas.revision,
    document: canvas.document(),
    automatic: input.automatic,
    createdBy: input.actorId,
    createdAt: input.now,
  };
  await versions.insert(version);
  return version;
}

async function makeRoom(
  versions: CanvasVersionRepository,
  canvasId: string,
  automatic: boolean,
): Promise<void> {
  const kept = await versions.countByCanvas(canvasId, automatic);
  if (!automatic) {
    if (kept >= MAX_CANVAS_VERSIONS) {
      throw new LimitExceededError(
        `A canvas keeps at most ${String(MAX_CANVAS_VERSIONS)} saved versions.`,
      );
    }
    return;
  }
  if (kept >= MAX_AUTOMATIC_CANVAS_VERSIONS) await versions.deleteOldestAutomatic(canvasId);
}
