import { useId } from 'react';
import {
  CANVAS_EDGE_LABEL_MAX_LENGTH,
  CANVAS_NODE_DESCRIPTION_MAX_LENGTH,
  CANVAS_NODE_LABEL_MAX_LENGTH,
  CANVAS_NODE_TECHNOLOGY_MAX_LENGTH,
  canvasOperationSchema,
  type CanvasDocument,
  type CanvasEdge,
  type CanvasNode,
} from '@omniboard/contracts';
import { Button } from '../shared/ui/button';
import { CANVAS_NODE_KIND_LABELS } from './canvas-kinds';
import { CommittedField } from './committed-field';
import { absolutePosition } from './to-flow-elements';
import type { CanvasOperations, NodePatch } from './use-canvas-operations';

const PROBE_ID = '00000000-0000-4000-8000-000000000000';
const NO_GROUP = '';

export interface NodeInspectorProps {
  readonly node: CanvasNode | null;
  readonly edge: CanvasEdge | null;
  readonly document: CanvasDocument;
  readonly operations: CanvasOperations;
}

function parseNodeField(field: 'label' | 'description' | 'technology', text: string) {
  const patch: NodePatch = { [field]: text };
  const result = canvasOperationSchema.safeParse({
    type: 'node.update',
    opId: PROBE_ID,
    nodeId: PROBE_ID,
    patch,
  });
  if (!result.success || result.data.type !== 'node.update') return null;
  return result.data.patch[field] ?? null;
}

function parseEdgeLabel(text: string): string | null {
  const result = canvasOperationSchema.safeParse({
    type: 'edge.update',
    opId: PROBE_ID,
    edgeId: PROBE_ID,
    patch: { label: text },
  });
  return result.success && result.data.type === 'edge.update' ? result.data.patch.label : null;
}

function descendantIds(nodes: readonly CanvasNode[], rootId: string): ReadonlySet<string> {
  const found = new Set([rootId]);
  for (let grew = true; grew;) {
    grew = false;
    for (const node of nodes) {
      if (node.parentId !== null && found.has(node.parentId) && !found.has(node.id)) {
        found.add(node.id);
        grew = true;
      }
    }
  }
  return found;
}

function GroupSelect({
  node,
  document,
  operations,
}: {
  readonly node: CanvasNode;
  readonly document: CanvasDocument;
  readonly operations: CanvasOperations;
}) {
  const selectId = useId();
  const excluded = descendantIds(document.nodes, node.id);
  const groups = document.nodes.filter(
    (other) => other.kind === 'group' && !excluded.has(other.id),
  );
  if (groups.length === 0 && node.parentId === null) return null;

  const moveTo = (parentId: string | null) => {
    const absolute = absolutePosition(document.nodes, node.id);
    const origin = parentId === null ? { x: 0, y: 0 } : absolutePosition(document.nodes, parentId);
    operations.moveNode(node.id, { x: absolute.x - origin.x, y: absolute.y - origin.y }, parentId);
  };

  return (
    <div className="ob-text-field">
      <label className="ob-text-field__label" htmlFor={selectId}>
        Группа
      </label>
      <select
        id={selectId}
        className="ob-text-field__input"
        value={node.parentId ?? NO_GROUP}
        onChange={(event) => {
          moveTo(event.target.value === NO_GROUP ? null : event.target.value);
        }}
      >
        <option value={NO_GROUP}>Без группы</option>
        {groups.map((group) => (
          <option key={group.id} value={group.id}>
            {group.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function NodeFields({
  node,
  document,
  operations,
}: {
  readonly node: CanvasNode;
  readonly document: CanvasDocument;
  readonly operations: CanvasOperations;
}) {
  return (
    <>
      <h2 className="ob-canvas-panel__title">{CANVAS_NODE_KIND_LABELS[node.kind]}</h2>
      <CommittedField
        key={`${node.id}:label`}
        label="Название"
        value={node.label}
        maxLength={CANVAS_NODE_LABEL_MAX_LENGTH}
        invalidMessage="Название не может быть пустым."
        parse={(text) => parseNodeField('label', text)}
        onCommit={(label) => {
          operations.updateNode(node.id, { label });
        }}
      />
      {node.kind !== 'group' && (
        <CommittedField
          key={`${node.id}:technology`}
          label="Технология"
          value={node.technology}
          maxLength={CANVAS_NODE_TECHNOLOGY_MAX_LENGTH}
          invalidMessage="Недопустимые символы в названии технологии."
          parse={(text) => parseNodeField('technology', text)}
          onCommit={(technology) => {
            operations.updateNode(node.id, { technology });
          }}
        />
      )}
      {node.kind !== 'group' && (
        <CommittedField
          key={`${node.id}:description`}
          label="Описание"
          value={node.description}
          maxLength={CANVAS_NODE_DESCRIPTION_MAX_LENGTH}
          multiline
          invalidMessage="Недопустимые символы в описании."
          parse={(text) => parseNodeField('description', text)}
          onCommit={(description) => {
            operations.updateNode(node.id, { description });
          }}
        />
      )}
      <GroupSelect node={node} document={document} operations={operations} />
      <Button
        onClick={() => {
          operations.deleteNode(node.id);
        }}
      >
        Удалить узел
      </Button>
    </>
  );
}

/**
 * Editor of the selected node or edge, using `node.update`, `edge.update`, `node.delete` and
 * `edge.delete` operations.
 */
export function NodeInspector({ node, edge, document, operations }: NodeInspectorProps) {
  return (
    <aside className="ob-canvas-panel" aria-label="Свойства">
      {node !== null && <NodeFields node={node} document={document} operations={operations} />}
      {node === null && edge !== null && (
        <>
          <h2 className="ob-canvas-panel__title">Связь</h2>
          <CommittedField
            key={edge.id}
            label="Подпись"
            value={edge.label}
            maxLength={CANVAS_EDGE_LABEL_MAX_LENGTH}
            invalidMessage="Недопустимые символы в подписи."
            parse={parseEdgeLabel}
            onCommit={(label) => {
              operations.updateEdge(edge.id, label);
            }}
          />
          <Button
            onClick={() => {
              operations.deleteEdge(edge.id);
            }}
          >
            Удалить связь
          </Button>
        </>
      )}
      {node === null && edge === null && (
        <p className="ob-canvas-panel__hint">Выберите узел или связь, чтобы изменить подписи.</p>
      )}
    </aside>
  );
}
