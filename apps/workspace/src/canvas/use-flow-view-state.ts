import { useCallback, useState } from 'react';
import type { EdgeChange, NodeChange, XYPosition } from '@xyflow/react';
import type { ArchitectureFlowNode, MeasuredSize } from './to-flow-elements';

export interface FlowViewState {
  readonly selectedNodeIds: ReadonlySet<string>;
  readonly selectedEdgeIds: ReadonlySet<string>;
  readonly measured: Readonly<Record<string, MeasuredSize>>;
  readonly dragged: Readonly<Record<string, XYPosition>>;
}

export const INITIAL_FLOW_VIEW_STATE: FlowViewState = {
  selectedNodeIds: new Set(),
  selectedEdgeIds: new Set(),
  measured: {},
  dragged: {},
};

function toggled(ids: ReadonlySet<string>, id: string, isSelected: boolean): ReadonlySet<string> {
  const next = new Set(ids);
  if (isSelected) next.add(id);
  else next.delete(id);
  return next;
}

function omit<Value>(record: Readonly<Record<string, Value>>, id: string) {
  return Object.fromEntries(Object.entries(record).filter(([key]) => key !== id));
}

/**
 * Applies view state that is not part of the document: selection, measured sizes and positions
 * during a drag. `remove` changes and drop positions are ignored, since only operations change the
 * document.
 */
export function reduceNodeChanges(
  state: FlowViewState,
  changes: readonly NodeChange<ArchitectureFlowNode>[],
): FlowViewState {
  return changes.reduce<FlowViewState>((current, change) => {
    switch (change.type) {
      case 'select':
        return {
          ...current,
          selectedNodeIds: toggled(current.selectedNodeIds, change.id, change.selected),
        };
      case 'dimensions':
        return change.dimensions === undefined
          ? current
          : { ...current, measured: { ...current.measured, [change.id]: change.dimensions } };
      case 'position':
        return change.dragging === true && change.position !== undefined
          ? { ...current, dragged: { ...current.dragged, [change.id]: change.position } }
          : current;
      case 'remove':
        return {
          ...current,
          selectedNodeIds: toggled(current.selectedNodeIds, change.id, false),
          measured: omit(current.measured, change.id),
          dragged: omit(current.dragged, change.id),
        };
      default:
        return current;
    }
  }, state);
}

export function reduceEdgeChanges(
  state: FlowViewState,
  changes: readonly EdgeChange[],
): FlowViewState {
  return changes.reduce<FlowViewState>((current, change) => {
    if (change.type === 'select') {
      return {
        ...current,
        selectedEdgeIds: toggled(current.selectedEdgeIds, change.id, change.selected),
      };
    }
    if (change.type === 'remove') {
      return {
        ...current,
        selectedEdgeIds: toggled(current.selectedEdgeIds, change.id, false),
      };
    }
    return current;
  }, state);
}

export interface FlowViewStateApi {
  readonly state: FlowViewState;
  readonly onNodesChange: (changes: NodeChange<ArchitectureFlowNode>[]) => void;
  readonly onEdgesChange: (changes: EdgeChange[]) => void;
  readonly finishDrag: (nodeIds: readonly string[]) => void;
  readonly selectNode: (nodeId: string) => void;
}

export function useFlowViewState(): FlowViewStateApi {
  const [state, setState] = useState(INITIAL_FLOW_VIEW_STATE);
  const onNodesChange = useCallback((changes: NodeChange<ArchitectureFlowNode>[]) => {
    setState((current) => reduceNodeChanges(current, changes));
  }, []);
  const onEdgesChange = useCallback((changes: EdgeChange[]) => {
    setState((current) => reduceEdgeChanges(current, changes));
  }, []);
  const finishDrag = useCallback((nodeIds: readonly string[]) => {
    setState((current) => ({
      ...current,
      dragged: Object.fromEntries(
        Object.entries(current.dragged).filter(([id]) => !nodeIds.includes(id)),
      ),
    }));
  }, []);
  const selectNode = useCallback((nodeId: string) => {
    setState((current) => ({
      ...current,
      selectedNodeIds: new Set([nodeId]),
      selectedEdgeIds: new Set(),
    }));
  }, []);
  return { state, onNodesChange, onEdgesChange, finishDrag, selectNode };
}
