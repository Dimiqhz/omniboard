import { Handle, Position, type NodeProps } from '@xyflow/react';
import { classNames } from '../../shared/ui/class-names';
import type { ArchitectureFlowNode } from '../to-flow-elements';
import { PeerTags } from './peer-tags';

/** A group: a frame of a given size that contains nested nodes. */
export function GroupNode({ data, selected }: NodeProps<ArchitectureFlowNode>) {
  const { label, highlights } = data;
  const peerColor = highlights[0]?.colorIndex;
  return (
    <div
      className={classNames(
        'ob-canvas-group',
        selected && 'ob-canvas-group--selected',
        peerColor !== undefined && `ob-canvas-group--peer ob-peer-color--${String(peerColor)}`,
      )}
    >
      <Handle type="target" position={Position.Left} />
      <PeerTags highlights={highlights} />
      <span className="ob-canvas-group__label">{label}</span>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
