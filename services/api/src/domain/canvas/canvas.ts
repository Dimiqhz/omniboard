import { InvalidCanvasOperationError } from '../errors/invalid-canvas-operation.error.js';
import { LimitExceededError } from '../errors/limit-exceeded.error.js';
import { NotFoundError } from '../errors/not-found.error.js';
import { VersionConflictError } from '../errors/version-conflict.error.js';
import { normalizeName } from '../name/normalize-name.js';
import { assertEdgeIsValid, assertEdgeLabelIsValid, type CanvasEdge } from './canvas-edge.js';
import { CanvasChangedEvent } from './canvas-changed.event.js';
import type { CanvasChangeset } from './canvas-changeset.js';
import { CANVAS_NAME_MAX_LENGTH, MAX_CANVAS_EDGES, MAX_CANVAS_NODES } from './canvas-limits.js';
import {
  applyNodePatch,
  assertNodeIsValid,
  assertPositionInBounds,
  clampPositionToBounds,
  isGroup,
  type CanvasNode,
  type CanvasPosition,
} from './canvas-node.js';
import type { CanvasOperation } from './canvas-operation.js';
import { CanvasResetEvent } from './canvas-reset.event.js';

const CANVAS_NAME_SUBJECT = 'Canvas name';
const INITIAL_REVISION = 0;

export interface CanvasDocument {
  readonly nodes: readonly CanvasNode[];
  readonly edges: readonly CanvasEdge[];
}

export interface CanvasProps extends CanvasDocument {
  readonly id: string;
  readonly projectId: string;
  readonly name: string;
  readonly revision: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface NewCanvas {
  readonly id: string;
  readonly projectId: string;
  readonly name: string;
  readonly now: Date;
}

class CanvasDraft {
  readonly nodes: Map<string, CanvasNode>;
  readonly edges: Map<string, CanvasEdge>;
  private readonly upsertedNodeIds = new Set<string>();
  private readonly upsertedEdgeIds = new Set<string>();
  private readonly removedNodeIds = new Set<string>();
  private readonly removedEdgeIds = new Set<string>();

  constructor(nodes: ReadonlyMap<string, CanvasNode>, edges: ReadonlyMap<string, CanvasEdge>) {
    this.nodes = new Map(nodes);
    this.edges = new Map(edges);
  }

  putNode(node: CanvasNode): void {
    this.nodes.set(node.id, node);
    this.upsertedNodeIds.add(node.id);
  }

  putEdge(edge: CanvasEdge): void {
    this.edges.set(edge.id, edge);
    this.upsertedEdgeIds.add(edge.id);
  }

  removeNode(nodeId: string): void {
    this.nodes.delete(nodeId);
    this.upsertedNodeIds.delete(nodeId);
    this.removedNodeIds.add(nodeId);
  }

  removeEdge(edgeId: string): void {
    this.edges.delete(edgeId);
    this.upsertedEdgeIds.delete(edgeId);
    this.removedEdgeIds.add(edgeId);
  }

  requireNode(nodeId: string): CanvasNode {
    const node = this.nodes.get(nodeId);
    if (node === undefined) throw new NotFoundError('Node does not exist on this canvas.');
    return node;
  }

  requireEdge(edgeId: string): CanvasEdge {
    const edge = this.edges.get(edgeId);
    if (edge === undefined) throw new NotFoundError('Edge does not exist on this canvas.');
    return edge;
  }

  requireGroup(nodeId: string): CanvasNode {
    const group = this.requireNode(nodeId);
    if (!isGroup(group)) throw new InvalidCanvasOperationError('A parent must be a group.');
    return group;
  }

  assertNoGroupCycle(nodeId: string, newParentId: string): void {
    let cursor: string | null = newParentId;
    for (let steps = 0; cursor !== null && steps <= this.nodes.size; steps += 1) {
      if (cursor === nodeId) {
        throw new InvalidCanvasOperationError('A group cannot be moved into itself.');
      }
      cursor = this.nodes.get(cursor)?.parentId ?? null;
    }
  }

  absolutePositionOf(nodeId: string): CanvasPosition {
    let x = 0;
    let y = 0;
    let cursor: string | null = nodeId;
    for (let steps = 0; cursor !== null && steps <= this.nodes.size; steps += 1) {
      const current = this.nodes.get(cursor);
      if (current === undefined) break;
      x += current.position.x;
      y += current.position.y;
      cursor = current.parentId;
    }
    return { x, y };
  }

  childrenOf(nodeId: string): readonly CanvasNode[] {
    return [...this.nodes.values()].filter((node) => node.parentId === nodeId);
  }

  edgesOf(nodeId: string): readonly CanvasEdge[] {
    return [...this.edges.values()].filter(
      (edge) => edge.source === nodeId || edge.target === nodeId,
    );
  }

  changeset(
    canvasId: string,
    revision: number,
    operation: CanvasOperation,
    actorId: string,
  ): CanvasChangeset {
    return {
      canvasId,
      revision,
      opId: operation.opId,
      actorId,
      upsertedNodes: [...this.upsertedNodeIds].flatMap((id) => this.nodes.get(id) ?? []),
      upsertedEdges: [...this.upsertedEdgeIds].flatMap((id) => this.edges.get(id) ?? []),
      removedNodeIds: [...this.removedNodeIds],
      removedEdgeIds: [...this.removedEdgeIds],
    };
  }
}

function createNode(draft: CanvasDraft, node: CanvasNode): void {
  if (draft.nodes.has(node.id)) throw new VersionConflictError('A node with this id exists.');
  if (draft.nodes.size >= MAX_CANVAS_NODES) {
    throw new LimitExceededError(`A canvas holds at most ${String(MAX_CANVAS_NODES)} nodes.`);
  }
  assertNodeIsValid(node);
  if (node.parentId !== null) draft.requireGroup(node.parentId);
  draft.putNode(node);
}

function moveNode(draft: CanvasDraft, operation: CanvasOperation & { type: 'node.move' }): void {
  const node = draft.requireNode(operation.nodeId);
  assertPositionInBounds(operation.position);
  const parentId = operation.parentId === undefined ? node.parentId : operation.parentId;
  if (parentId !== null) {
    if (parentId === node.id) {
      throw new InvalidCanvasOperationError('A node cannot be its own parent.');
    }
    draft.requireGroup(parentId);
    draft.assertNoGroupCycle(node.id, parentId);
  }
  draft.putNode({ ...node, position: operation.position, parentId });
}

function updateNode(
  draft: CanvasDraft,
  operation: CanvasOperation & { type: 'node.update' },
): void {
  const node = draft.requireNode(operation.nodeId);
  const next = applyNodePatch(node, operation.patch);
  assertNodeIsValid(next);
  if (isGroup(node) && !isGroup(next) && draft.childrenOf(node.id).length > 0) {
    throw new InvalidCanvasOperationError('A group with nodes inside cannot change its kind.');
  }
  draft.putNode(next);
}

function deleteNode(draft: CanvasDraft, nodeId: string): void {
  draft.requireNode(nodeId);
  const origin = draft.absolutePositionOf(nodeId);
  for (const edge of draft.edgesOf(nodeId)) draft.removeEdge(edge.id);
  for (const child of draft.childrenOf(nodeId)) {
    const position = clampPositionToBounds({
      x: child.position.x + origin.x,
      y: child.position.y + origin.y,
    });
    draft.putNode({ ...child, parentId: null, position });
  }
  draft.removeNode(nodeId);
}

function createEdge(draft: CanvasDraft, edge: CanvasEdge): void {
  if (draft.edges.has(edge.id)) throw new VersionConflictError('An edge with this id exists.');
  if (draft.edges.size >= MAX_CANVAS_EDGES) {
    throw new LimitExceededError(`A canvas holds at most ${String(MAX_CANVAS_EDGES)} edges.`);
  }
  assertEdgeIsValid(edge);
  draft.requireNode(edge.source);
  draft.requireNode(edge.target);
  draft.putEdge(edge);
}

function updateEdge(
  draft: CanvasDraft,
  operation: CanvasOperation & { type: 'edge.update' },
): void {
  const edge = draft.requireEdge(operation.edgeId);
  assertEdgeLabelIsValid(operation.patch.label);
  draft.putEdge({ ...edge, label: operation.patch.label });
}

function applyToDraft(draft: CanvasDraft, operation: CanvasOperation): void {
  switch (operation.type) {
    case 'node.create':
      createNode(draft, operation.node);
      break;
    case 'node.move':
      moveNode(draft, operation);
      break;
    case 'node.update':
      updateNode(draft, operation);
      break;
    case 'node.delete':
      deleteNode(draft, operation.nodeId);
      break;
    case 'edge.create':
      createEdge(draft, operation.edge);
      break;
    case 'edge.update':
      updateEdge(draft, operation);
      break;
    case 'edge.delete':
      draft.requireEdge(operation.edgeId);
      draft.removeEdge(operation.edgeId);
      break;
  }
}

/**
 * Immutable: an operation or restore returns the next state (revision + 1) and its events. The
 * revision is the server order, so the caller must serialise operations per canvas.
 */
export class Canvas {
  readonly id: string;
  readonly projectId: string;
  readonly name: string;
  readonly revision: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  private readonly nodesById: ReadonlyMap<string, CanvasNode>;
  private readonly edgesById: ReadonlyMap<string, CanvasEdge>;

  constructor(props: CanvasProps) {
    this.id = props.id;
    this.projectId = props.projectId;
    this.name = props.name;
    this.revision = props.revision;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
    this.nodesById = new Map(props.nodes.map((node) => [node.id, node]));
    this.edgesById = new Map(props.edges.map((edge) => [edge.id, edge]));
  }

  static create(input: NewCanvas): Canvas {
    return new Canvas({
      id: input.id,
      projectId: input.projectId,
      name: normalizeName(input.name, CANVAS_NAME_MAX_LENGTH, CANVAS_NAME_SUBJECT),
      revision: INITIAL_REVISION,
      nodes: [],
      edges: [],
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  get nodes(): readonly CanvasNode[] {
    return [...this.nodesById.values()];
  }

  get edges(): readonly CanvasEdge[] {
    return [...this.edgesById.values()];
  }

  document(): CanvasDocument {
    return { nodes: this.nodes, edges: this.edges };
  }

  apply(
    operation: CanvasOperation,
    actorId: string,
    now: Date,
  ): { canvas: Canvas; changeset: CanvasChangeset; events: readonly [CanvasChangedEvent] } {
    const draft = new CanvasDraft(this.nodesById, this.edgesById);
    applyToDraft(draft, operation);
    const canvas = new Canvas({
      ...this.props(),
      nodes: [...draft.nodes.values()],
      edges: [...draft.edges.values()],
      revision: this.revision + 1,
      updatedAt: now,
    });
    const changeset = draft.changeset(this.id, canvas.revision, operation, actorId);
    return { canvas, changeset, events: [new CanvasChangedEvent(changeset)] };
  }

  replaceDocument(
    document: CanvasDocument,
    now: Date,
  ): { canvas: Canvas; events: readonly [CanvasResetEvent] } {
    const canvas = new Canvas({
      ...this.props(),
      ...document,
      revision: this.revision + 1,
      updatedAt: now,
    });
    return {
      canvas,
      events: [new CanvasResetEvent(this.id, canvas.revision, canvas.nodes, canvas.edges)],
    };
  }

  private props(): CanvasProps {
    return {
      id: this.id,
      projectId: this.projectId,
      name: this.name,
      revision: this.revision,
      nodes: this.nodes,
      edges: this.edges,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }
}
