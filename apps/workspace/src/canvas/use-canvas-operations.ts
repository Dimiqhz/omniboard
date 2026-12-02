import { useMemo } from 'react';
import {
  CANVAS_COORDINATE_LIMIT,
  type CanvasNode,
  type CanvasNodeKind,
  type CanvasOperation,
  type CanvasPosition,
} from '@omniboard/contracts';
import { useAppDispatch } from '../store/hooks';
import { CANVAS_NODE_KIND_LABELS, GROUP_DEFAULT_SIZE } from './canvas-kinds';
import { operationSubmitted } from './canvas-sync.slice';

export type NodePatch = Extract<CanvasOperation, { type: 'node.update' }>['patch'];

export interface CanvasOperations {
  readonly createNode: (
    kind: CanvasNodeKind,
    position: CanvasPosition,
    parentId?: string | null,
  ) => string;
  readonly moveNode: (nodeId: string, position: CanvasPosition, parentId?: string | null) => void;
  readonly updateNode: (nodeId: string, patch: NodePatch) => void;
  readonly deleteNode: (nodeId: string) => void;
  readonly createEdge: (source: string, target: string) => void;
  readonly updateEdge: (edgeId: string, label: string) => void;
  readonly deleteEdge: (edgeId: string) => void;
}

function clampCoordinate(value: number): number {
  return Math.max(-CANVAS_COORDINATE_LIMIT, Math.min(CANVAS_COORDINATE_LIMIT, value));
}

function clampPosition({ x, y }: CanvasPosition): CanvasPosition {
  return { x: clampCoordinate(x), y: clampCoordinate(y) };
}

function newNode(
  id: string,
  kind: CanvasNodeKind,
  position: CanvasPosition,
  parentId: string | null,
): CanvasNode {
  return {
    id,
    kind,
    position: clampPosition(position),
    size: kind === 'group' ? { ...GROUP_DEFAULT_SIZE } : null,
    label: CANVAS_NODE_KIND_LABELS[kind],
    description: '',
    technology: '',
    parentId,
  };
}

/**
 * Canvas operations: each gets its own `opId` and goes to the sync slice, from which the middleware
 * sends it.
 */
export function useCanvasOperations(canvasId: string): CanvasOperations {
  const dispatch = useAppDispatch();
  return useMemo(() => {
    const submit = (operation: CanvasOperation) => {
      dispatch(operationSubmitted({ canvasId, operation }));
    };
    return {
      createNode: (kind, position, parentId = null) => {
        const id = crypto.randomUUID();
        submit({
          type: 'node.create',
          opId: crypto.randomUUID(),
          node: newNode(id, kind, position, parentId),
        });
        return id;
      },
      moveNode: (nodeId, position, parentId) => {
        submit({
          type: 'node.move',
          opId: crypto.randomUUID(),
          nodeId,
          position: clampPosition(position),
          ...(parentId === undefined ? {} : { parentId }),
        });
      },
      updateNode: (nodeId, patch) => {
        submit({ type: 'node.update', opId: crypto.randomUUID(), nodeId, patch });
      },
      deleteNode: (nodeId) => {
        submit({ type: 'node.delete', opId: crypto.randomUUID(), nodeId });
      },
      createEdge: (source, target) => {
        submit({
          type: 'edge.create',
          opId: crypto.randomUUID(),
          edge: { id: crypto.randomUUID(), source, target, label: '' },
        });
      },
      updateEdge: (edgeId, label) => {
        submit({ type: 'edge.update', opId: crypto.randomUUID(), edgeId, patch: { label } });
      },
      deleteEdge: (edgeId) => {
        submit({ type: 'edge.delete', opId: crypto.randomUUID(), edgeId });
      },
    };
  }, [dispatch, canvasId]);
}
