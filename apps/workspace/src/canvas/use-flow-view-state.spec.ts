import type { EdgeChange, NodeChange } from '@xyflow/react';
import {
  INITIAL_FLOW_VIEW_STATE,
  reduceEdgeChanges,
  reduceNodeChanges,
  type FlowViewState,
} from './use-flow-view-state';
import type { ArchitectureFlowNode } from './to-flow-elements';

type Change = NodeChange<ArchitectureFlowNode>;

const withSelectedNode = (id: string): FlowViewState => ({
  ...INITIAL_FLOW_VIEW_STATE,
  selectedNodeIds: new Set([id]),
});

describe('reduceNodeChanges', () => {
  it('ведёт выделение узлов по изменениям select', () => {
    const selected = reduceNodeChanges(INITIAL_FLOW_VIEW_STATE, [
      { id: 'a', type: 'select', selected: true },
      { id: 'b', type: 'select', selected: true },
    ]);
    const deselected = reduceNodeChanges(selected, [{ id: 'a', type: 'select', selected: false }]);

    expect([...selected.selectedNodeIds]).toEqual(['a', 'b']);
    expect([...deselected.selectedNodeIds]).toEqual(['b']);
  });

  it('запоминает измеренный размер узла', () => {
    const state = reduceNodeChanges(INITIAL_FLOW_VIEW_STATE, [
      { id: 'a', type: 'dimensions', dimensions: { width: 180, height: 64 } },
    ]);

    expect(state.measured).toEqual({ a: { width: 180, height: 64 } });
  });

  it('запоминает положение, пока узел тащат; изменение после отпускания состояние не меняет', () => {
    const dragging = reduceNodeChanges(INITIAL_FLOW_VIEW_STATE, [
      { id: 'a', type: 'position', position: { x: 40, y: 60 }, dragging: true },
    ]);
    const dropped = reduceNodeChanges(dragging, [
      { id: 'a', type: 'position', position: { x: 40, y: 60 }, dragging: false },
    ]);

    expect(dragging.dragged).toEqual({ a: { x: 40, y: 60 } });
    expect(dropped.dragged).toEqual({ a: { x: 40, y: 60 } });
    expect(
      reduceNodeChanges(INITIAL_FLOW_VIEW_STATE, [
        { id: 'a', type: 'position', position: { x: 1, y: 1 }, dragging: false },
      ]).dragged,
    ).toEqual({});
  });

  it('при remove забывает выделение, размер и положение узла, но не удаляет его из документа', () => {
    const state = reduceNodeChanges(withSelectedNode('a'), [
      { id: 'a', type: 'dimensions', dimensions: { width: 1, height: 1 } },
      { id: 'a', type: 'position', position: { x: 1, y: 1 }, dragging: true },
    ]);

    const removed = reduceNodeChanges(state, [{ id: 'a', type: 'remove' }] satisfies Change[]);

    expect(removed.selectedNodeIds.size).toBe(0);
    expect(removed.measured).toEqual({});
    expect(removed.dragged).toEqual({});
  });
});

describe('reduceEdgeChanges', () => {
  it('ведёт выделение связей и игнорирует остальные изменения', () => {
    const selected = reduceEdgeChanges(INITIAL_FLOW_VIEW_STATE, [
      { id: 'e1', type: 'select', selected: true },
    ]);
    const unchanged = reduceEdgeChanges(selected, [
      { id: 'e1', type: 'replace', item: { id: 'e1', source: 'a', target: 'b' } },
    ] satisfies EdgeChange[]);
    const removed = reduceEdgeChanges(selected, [{ id: 'e1', type: 'remove' }]);

    expect([...selected.selectedEdgeIds]).toEqual(['e1']);
    expect(unchanged).toBe(selected);
    expect(removed.selectedEdgeIds.size).toBe(0);
  });
});
