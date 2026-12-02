import { useCallback, useMemo } from 'react';
import {
  Background,
  MiniMap,
  ReactFlow,
  type Connection,
  type EdgeTypes,
  type NodeTypes,
  type OnBeforeDelete,
  type OnDelete,
  type OnNodeDrag,
} from '@xyflow/react';
import type { CanvasDocument } from '@omniboard/contracts';
import { LabelledEdge } from './edges/labelled-edge';
import { ArchitectureNode } from './nodes/architecture-node';
import { GroupNode } from './nodes/group-node';
import type { FlowViewStateApi } from './use-flow-view-state';
import type { CanvasOperations } from './use-canvas-operations';
import { usePresenceBroadcast } from './use-presence-broadcast';
import { PresenceLayer } from './presence-layer';
import type { CanvasPeer } from './presence.slice';
import {
  CANVAS_SNAP_GRID,
  LABELLED_EDGE_TYPE,
  toFlowEdges,
  toFlowNodes,
  type ArchitectureFlowNode,
} from './to-flow-elements';
import '@xyflow/react/dist/base.css';

const NODE_TYPES: NodeTypes = {
  service: ArchitectureNode,
  database: ArchitectureNode,
  queue: ArchitectureNode,
  external: ArchitectureNode,
  note: ArchitectureNode,
  group: GroupNode,
};

const EDGE_TYPES: EdgeTypes = { [LABELLED_EDGE_TYPE]: LabelledEdge };
const DELETE_KEYS = ['Backspace', 'Delete'];

export interface CanvasFlowProps {
  readonly canvasId: string;
  readonly document: CanvasDocument;
  readonly peers: readonly CanvasPeer[];
  readonly view: FlowViewStateApi;
  readonly operations: CanvasOperations;
}

/**
 * React Flow canvas area. The document is the only source of nodes and edges: user edits become
 * operations, and the screen shows the confirmed document plus pending ones.
 */
export function CanvasFlow({ canvasId, document, peers, view, operations }: CanvasFlowProps) {
  const { state, onNodesChange, onEdgesChange, finishDrag } = view;
  const nodes = useMemo(
    () =>
      toFlowNodes(document.nodes, {
        peers,
        selectedIds: state.selectedNodeIds,
        measured: state.measured,
        dragged: state.dragged,
      }),
    [document.nodes, peers, state.selectedNodeIds, state.measured, state.dragged],
  );
  const edges = useMemo(
    () => toFlowEdges(document.edges, state.selectedEdgeIds),
    [document.edges, state.selectedEdgeIds],
  );
  const trackPointer = usePresenceBroadcast(canvasId, state.selectedNodeIds);

  const onNodeDragStop = useCallback<OnNodeDrag<ArchitectureFlowNode>>(
    (_event, _node, dragged) => {
      const stored = new Map(document.nodes.map((node) => [node.id, node.position]));
      for (const { id, position } of dragged) {
        const current = stored.get(id);
        if (current === undefined) continue;
        if (current.x !== position.x || current.y !== position.y) operations.moveNode(id, position);
      }
      finishDrag(dragged.map(({ id }) => id));
    },
    [document.nodes, operations, finishDrag],
  );

  const onConnect = useCallback(
    ({ source, target }: Connection) => {
      operations.createEdge(source, target);
    },
    [operations],
  );

  const onBeforeDelete = useCallback<OnBeforeDelete<ArchitectureFlowNode>>(
    ({ nodes: candidates, edges: connected }) => {
      const removed = candidates.filter((node) => node.selected === true);
      const removedIds = new Set(removed.map((node) => node.id));
      return Promise.resolve({
        nodes: removed,
        edges: connected.filter(
          (edge) =>
            edge.selected === true || removedIds.has(edge.source) || removedIds.has(edge.target),
        ),
      });
    },
    [],
  );

  const onDelete = useCallback<OnDelete<ArchitectureFlowNode>>(
    ({ nodes: removedNodes, edges: removedEdges }) => {
      const removedIds = new Set(removedNodes.map((node) => node.id));
      for (const node of removedNodes) operations.deleteNode(node.id);
      for (const edge of removedEdges) {
        if (!removedIds.has(edge.source) && !removedIds.has(edge.target)) {
          operations.deleteEdge(edge.id);
        }
      }
    },
    [operations],
  );

  return (
    <ReactFlow
      className="ob-canvas-flow"
      aria-label="Схема"
      nodes={nodes}
      edges={edges}
      nodeTypes={NODE_TYPES}
      edgeTypes={EDGE_TYPES}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onNodeDragStop={onNodeDragStop}
      onConnect={onConnect}
      onBeforeDelete={onBeforeDelete}
      onDelete={onDelete}
      onMouseMove={trackPointer}
      deleteKeyCode={DELETE_KEYS}
      snapToGrid
      snapGrid={CANVAS_SNAP_GRID}
      fitView
    >
      <Background />
      <MiniMap pannable zoomable position="bottom-left" />
      <PresenceLayer peers={peers} />
    </ReactFlow>
  );
}
