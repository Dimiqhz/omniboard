import { InvalidCanvasOperationError } from '../errors/invalid-canvas-operation.error.js';
import {
  CANVAS_COORDINATE_LIMIT,
  CANVAS_NODE_DESCRIPTION_MAX_LENGTH,
  CANVAS_NODE_LABEL_MAX_LENGTH,
  CANVAS_NODE_SIZE_MAX,
  CANVAS_NODE_SIZE_MIN,
  CANVAS_NODE_TECHNOLOGY_MAX_LENGTH,
} from './canvas-limits.js';

export type CanvasNodeKind = 'service' | 'database' | 'queue' | 'external' | 'note' | 'group';

export interface CanvasPosition {
  readonly x: number;
  readonly y: number;
}

export interface CanvasSize {
  readonly width: number;
  readonly height: number;
}

/** `size` is set only for groups and is null for other kinds; `parentId` names a group. */
export interface CanvasNode {
  readonly id: string;
  readonly kind: CanvasNodeKind;
  readonly position: CanvasPosition;
  readonly size: CanvasSize | null;
  readonly label: string;
  readonly description: string;
  readonly technology: string;
  readonly parentId: string | null;
}

/** Fields an update may change; an absent field keeps its value. */
export interface CanvasNodePatch {
  readonly label?: string | undefined;
  readonly description?: string | undefined;
  readonly technology?: string | undefined;
  readonly kind?: CanvasNodeKind | undefined;
  readonly size?: CanvasSize | null | undefined;
}

export function isGroup(node: CanvasNode): boolean {
  return node.kind === 'group';
}

/** Copies only the fields present in the patch (last write wins per field). */
export function applyNodePatch(node: CanvasNode, patch: CanvasNodePatch): CanvasNode {
  return {
    ...node,
    label: patch.label ?? node.label,
    description: patch.description ?? node.description,
    technology: patch.technology ?? node.technology,
    kind: patch.kind ?? node.kind,
    size: patch.size === undefined ? node.size : patch.size,
  };
}

/** Checks the invariants of a node that do not depend on the rest of the document. */
export function assertNodeIsValid(node: CanvasNode): void {
  if (node.label.trim().length === 0) {
    throw new InvalidCanvasOperationError('A node label must not be empty.');
  }
  assertMaxLength(node.label, CANVAS_NODE_LABEL_MAX_LENGTH, 'A node label');
  assertMaxLength(node.description, CANVAS_NODE_DESCRIPTION_MAX_LENGTH, 'A node description');
  assertMaxLength(node.technology, CANVAS_NODE_TECHNOLOGY_MAX_LENGTH, 'A node technology');
  assertPositionInBounds(node.position);
  if (isGroup(node) !== (node.size !== null)) {
    throw new InvalidCanvasOperationError(
      'A group has a size and a node of any other kind has none.',
    );
  }
  if (node.size !== null) assertSizeInBounds(node.size);
  if (node.parentId === node.id) {
    throw new InvalidCanvasOperationError('A node cannot be its own parent.');
  }
}

export function clampPositionToBounds(position: CanvasPosition): CanvasPosition {
  const clamp = (coordinate: number) =>
    Math.min(CANVAS_COORDINATE_LIMIT, Math.max(-CANVAS_COORDINATE_LIMIT, coordinate));
  return { x: clamp(position.x), y: clamp(position.y) };
}

export function assertPositionInBounds(position: CanvasPosition): void {
  for (const coordinate of [position.x, position.y]) {
    if (!Number.isFinite(coordinate) || Math.abs(coordinate) > CANVAS_COORDINATE_LIMIT) {
      throw new InvalidCanvasOperationError(
        `A coordinate must be a number within ±${String(CANVAS_COORDINATE_LIMIT)}.`,
      );
    }
  }
}

function assertSizeInBounds(size: CanvasSize): void {
  for (const side of [size.width, size.height]) {
    if (!Number.isFinite(side) || side < CANVAS_NODE_SIZE_MIN || side > CANVAS_NODE_SIZE_MAX) {
      throw new InvalidCanvasOperationError(
        `A group side must be between ${String(CANVAS_NODE_SIZE_MIN)} and ${String(CANVAS_NODE_SIZE_MAX)}.`,
      );
    }
  }
}

export function assertMaxLength(value: string, maxLength: number, subject: string): void {
  if (value.length > maxLength) {
    throw new InvalidCanvasOperationError(
      `${subject} must be at most ${String(maxLength)} characters.`,
    );
  }
}
