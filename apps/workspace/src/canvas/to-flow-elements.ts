import { MarkerType, type Edge, type Node, type SnapGrid, type XYPosition } from '@xyflow/react';
import type { CanvasEdge, CanvasNode, CanvasNodeKind } from '@omniboard/contracts';
import { CANVAS_NODE_KIND_LABELS } from './canvas-kinds';
import { peerColorIndex } from './peer-color';
import type { CanvasPeer } from './presence.slice';

/** Snap grid step for dragged and new nodes. */
export const CANVAS_SNAP_GRID: SnapGrid = [20, 20];

export const LABELLED_EDGE_TYPE = 'labelled';

const EDGE_COLOR = 'var(--ob-color-border-strong)';

export interface PeerHighlight {
  readonly connectionId: string;
  readonly name: string;
  readonly colorIndex: number;
}

export type ArchitectureNodeData = {
  kind: CanvasNodeKind;
  label: string;
  description: string;
  technology: string;
  highlights: readonly PeerHighlight[];
};

export type ArchitectureFlowNode = Node<ArchitectureNodeData, CanvasNodeKind>;

export interface MeasuredSize {
  readonly width?: number;
  readonly height?: number;
}

export interface FlowNodeOptions {
  readonly peers: readonly CanvasPeer[];
  readonly selectedIds: ReadonlySet<string>;
  readonly measured: Readonly<Record<string, MeasuredSize>>;
  readonly dragged: Readonly<Record<string, XYPosition>>;
}

function highlightsByNode(peers: readonly CanvasPeer[]): ReadonlyMap<string, PeerHighlight[]> {
  const byNode = new Map<string, PeerHighlight[]>();
  for (const peer of peers) {
    const highlight: PeerHighlight = {
      connectionId: peer.connectionId,
      name: peer.displayName,
      colorIndex: peerColorIndex(peer.userId),
    };
    for (const nodeId of peer.selectedNodeIds) {
      byNode.set(nodeId, [...(byNode.get(nodeId) ?? []), highlight]);
    }
  }
  return byNode;
}

function parentsFirst(nodes: readonly CanvasNode[]): CanvasNode[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const placed = new Set<string>();
  const ordered: CanvasNode[] = [];
  const place = (node: CanvasNode): void => {
    if (placed.has(node.id)) return;
    placed.add(node.id);
    const parent = node.parentId === null ? undefined : byId.get(node.parentId);
    if (parent !== undefined) place(parent);
    ordered.push(node);
  };
  nodes.forEach(place);
  return ordered;
}

const NO_HIGHLIGHTS: readonly PeerHighlight[] = [];

/**
 * Converts canvas nodes to React Flow nodes, with nesting via `parentId` and `extent: 'parent'` and
 * highlighting of participants' selections.
 */
export function toFlowNodes(
  nodes: readonly CanvasNode[],
  options: FlowNodeOptions,
): ArchitectureFlowNode[] {
  const ids = new Set(nodes.map((node) => node.id));
  const highlights = highlightsByNode(options.peers);
  return parentsFirst(nodes).map((node) => {
    const parentId = node.parentId !== null && ids.has(node.parentId) ? node.parentId : undefined;
    const measured = options.measured[node.id];
    return {
      id: node.id,
      type: node.kind,
      position: options.dragged[node.id] ?? node.position,
      data: {
        kind: node.kind,
        label: node.label,
        description: node.description,
        technology: node.technology,
        highlights: highlights.get(node.id) ?? NO_HIGHLIGHTS,
      },
      selected: options.selectedIds.has(node.id),
      ariaLabel: `${CANVAS_NODE_KIND_LABELS[node.kind]}: ${node.label}`,
      ...(parentId === undefined ? {} : { parentId, extent: 'parent' as const }),
      ...(node.size === null
        ? {}
        : { style: { width: node.size.width, height: node.size.height } }),
      ...(measured === undefined ? {} : { measured }),
    };
  });
}

/** Converts canvas edges to React Flow edges with a label and an end arrow. */
export function toFlowEdges(
  edges: readonly CanvasEdge[],
  selectedIds: ReadonlySet<string>,
): Edge[] {
  return edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    type: LABELLED_EDGE_TYPE,
    label: edge.label,
    selected: selectedIds.has(edge.id),
    markerEnd: { type: MarkerType.ArrowClosed, color: EDGE_COLOR },
  }));
}

/** Absolute node position on the canvas; nested positions are stored relative to their group. */
export function absolutePosition(nodes: readonly CanvasNode[], nodeId: string): XYPosition {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const visited = new Set<string>();
  let x = 0;
  let y = 0;
  for (let current = byId.get(nodeId); current !== undefined;) {
    if (visited.has(current.id)) break;
    visited.add(current.id);
    x += current.position.x;
    y += current.position.y;
    current = current.parentId === null ? undefined : byId.get(current.parentId);
  }
  return { x, y };
}
