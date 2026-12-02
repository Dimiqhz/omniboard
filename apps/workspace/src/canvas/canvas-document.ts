import {
  CANVAS_COORDINATE_LIMIT,
  type CanvasChangeset,
  type CanvasDocument,
  type CanvasEdge,
  type CanvasNode,
  type CanvasOperation,
} from '@omniboard/contracts';
import { absolutePosition } from './to-flow-elements';

export const EMPTY_CANVAS_DOCUMENT: CanvasDocument = { nodes: [], edges: [] };

function upsertById<Item extends { readonly id: string }>(
  items: readonly Item[],
  removedIds: readonly string[],
  upserted: readonly Item[],
): Item[] {
  const removed = new Set(removedIds);
  const replacements = new Map(upserted.map((item) => [item.id, item]));
  const kept = items
    .filter((item) => !removed.has(item.id))
    .map((item) => replacements.get(item.id) ?? item);
  const present = new Set(kept.map((item) => item.id));
  return [...kept, ...upserted.filter((item) => !present.has(item.id))];
}

/**
 * Applies the server result of an operation: removals, then inserts and replacements, preserving
 * node order.
 */
export function applyChangeset(
  document: CanvasDocument,
  changeset: CanvasChangeset,
): CanvasDocument {
  return {
    nodes: upsertById(document.nodes, changeset.removedNodeIds, changeset.upsertedNodes),
    edges: upsertById(document.edges, changeset.removedEdgeIds, changeset.upsertedEdges),
  };
}

function isGroupIn(nodes: readonly CanvasNode[], nodeId: string): boolean {
  return nodes.some((node) => node.id === nodeId && node.kind === 'group');
}

function replaceNode(
  document: CanvasDocument,
  nodeId: string,
  change: (node: CanvasNode) => CanvasNode,
): CanvasDocument {
  if (!document.nodes.some((node) => node.id === nodeId)) return document;
  return {
    ...document,
    nodes: document.nodes.map((node) => (node.id === nodeId ? change(node) : node)),
  };
}

function createNode(document: CanvasDocument, node: CanvasNode): CanvasDocument {
  if (document.nodes.some((existing) => existing.id === node.id)) return document;
  if (node.parentId !== null && !isGroupIn(document.nodes, node.parentId)) return document;
  return { ...document, nodes: [...document.nodes, node] };
}

function moveNode(
  document: CanvasDocument,
  operation: Extract<CanvasOperation, { type: 'node.move' }>,
): CanvasDocument {
  const { nodeId, parentId, position } = operation;
  if (parentId !== undefined && parentId !== null) {
    if (parentId === nodeId || !isGroupIn(document.nodes, parentId)) return document;
  }
  return replaceNode(document, nodeId, (node) => ({
    ...node,
    position,
    parentId: parentId === undefined ? node.parentId : parentId,
  }));
}

const clampToCanvas = (coordinate: number): number =>
  Math.min(CANVAS_COORDINATE_LIMIT, Math.max(-CANVAS_COORDINATE_LIMIT, coordinate));

function deleteNode(document: CanvasDocument, nodeId: string): CanvasDocument {
  if (!document.nodes.some((node) => node.id === nodeId)) return document;
  const origin = absolutePosition(document.nodes, nodeId);
  const release = (child: CanvasNode): CanvasNode => ({
    ...child,
    parentId: null,
    position: {
      x: clampToCanvas(child.position.x + origin.x),
      y: clampToCanvas(child.position.y + origin.y),
    },
  });
  return {
    nodes: document.nodes
      .filter((node) => node.id !== nodeId)
      .map((node) => (node.parentId === nodeId ? release(node) : node)),
    edges: document.edges.filter((edge) => edge.source !== nodeId && edge.target !== nodeId),
  };
}

function createEdge(document: CanvasDocument, edge: CanvasEdge): CanvasDocument {
  const hasNode = (nodeId: string) => document.nodes.some((node) => node.id === nodeId);
  if (document.edges.some((existing) => existing.id === edge.id)) return document;
  if (!hasNode(edge.source) || !hasNode(edge.target)) return document;
  return { ...document, edges: [...document.edges, edge] };
}

/**
 * Applies an unconfirmed operation locally, merging field edits so that edits to different fields
 * of a node both survive. An operation whose precondition is missing from the document is skipped,
 * as the server would reject it.
 */
export function applyOperation(
  document: CanvasDocument,
  operation: CanvasOperation,
): CanvasDocument {
  switch (operation.type) {
    case 'node.create':
      return createNode(document, operation.node);
    case 'node.move':
      return moveNode(document, operation);
    case 'node.update':
      return replaceNode(document, operation.nodeId, (node) => ({ ...node, ...operation.patch }));
    case 'node.delete':
      return deleteNode(document, operation.nodeId);
    case 'edge.create':
      return createEdge(document, operation.edge);
    case 'edge.update':
      return {
        ...document,
        edges: document.edges.map((edge) =>
          edge.id === operation.edgeId ? { ...edge, ...operation.patch } : edge,
        ),
      };
    case 'edge.delete':
      return { ...document, edges: document.edges.filter((edge) => edge.id !== operation.edgeId) };
  }
}

/** The displayed document: the confirmed one plus pending operations in send order. */
export function overlayOperations(
  confirmed: CanvasDocument,
  operations: readonly CanvasOperation[],
): CanvasDocument {
  return operations.reduce(applyOperation, confirmed);
}
