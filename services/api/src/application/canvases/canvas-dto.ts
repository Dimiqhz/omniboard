import type {
  Canvas as CanvasDto,
  CanvasChangeset as CanvasChangesetDto,
  CanvasVersion as CanvasVersionDto,
  CanvasView as CanvasViewDto,
} from '@omniboard/contracts';
import type { Canvas } from '../../domain/canvas/canvas.js';
import type { CanvasChangeset } from '../../domain/canvas/canvas-changeset.js';
import type { CanvasVersionRecord } from '../canvas-unit-of-work.port.js';

export function toCanvasDto(canvas: Canvas): CanvasDto {
  return {
    id: canvas.id,
    projectId: canvas.projectId,
    name: canvas.name,
    revision: canvas.revision,
    createdAt: canvas.createdAt.toISOString(),
    updatedAt: canvas.updatedAt.toISOString(),
  };
}

export function toCanvasViewDto(canvas: Canvas): CanvasViewDto {
  return {
    canvas: toCanvasDto(canvas),
    document: { nodes: [...canvas.nodes], edges: [...canvas.edges] },
  };
}

export function toCanvasChangesetDto(changeset: CanvasChangeset): CanvasChangesetDto {
  return {
    ...changeset,
    upsertedNodes: [...changeset.upsertedNodes],
    upsertedEdges: [...changeset.upsertedEdges],
    removedNodeIds: [...changeset.removedNodeIds],
    removedEdgeIds: [...changeset.removedEdgeIds],
  };
}

/** Omits the snapshot document, which stays on the server until a restore. */
export function toCanvasVersionDto(version: CanvasVersionRecord): CanvasVersionDto {
  return {
    id: version.id,
    canvasId: version.canvasId,
    number: version.number,
    label: version.label,
    revision: version.revision,
    createdBy: version.createdBy,
    createdAt: version.createdAt.toISOString(),
  };
}
