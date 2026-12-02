import { Handle, Position, type NodeProps } from '@xyflow/react';
import { classNames } from '../../shared/ui/class-names';
import { CANVAS_NODE_KIND_LABELS } from '../canvas-kinds';
import type { ArchitectureFlowNode } from '../to-flow-elements';
import { PeerTags } from './peer-tags';

/**
 * A canvas node: service, database, queue, external system or note. Its text is rendered only as
 * React text.
 */
export function ArchitectureNode({ data, selected }: NodeProps<ArchitectureFlowNode>) {
  const { kind, label, technology, description, highlights } = data;
  const peerColor = highlights[0]?.colorIndex;
  return (
    <div
      className={classNames(
        'ob-canvas-node',
        `ob-canvas-node--${kind}`,
        selected && 'ob-canvas-node--selected',
        peerColor !== undefined && `ob-canvas-node--peer ob-peer-color--${String(peerColor)}`,
      )}
    >
      <Handle type="target" position={Position.Left} />
      <PeerTags highlights={highlights} />
      <span className="ob-canvas-node__kind">{CANVAS_NODE_KIND_LABELS[kind]}</span>
      <span className="ob-canvas-node__label">{label}</span>
      {technology !== '' && <span className="ob-canvas-node__technology">{technology}</span>}
      {description !== '' && <p className="ob-canvas-node__description">{description}</p>}
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
