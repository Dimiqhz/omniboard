import { EXPORT_EXCLUDE_ATTRIBUTE } from '../export-canvas-image';
import type { PeerHighlight } from '../to-flow-elements';

export interface PeerTagsProps {
  readonly highlights: readonly PeerHighlight[];
}

const EXPORT_EXCLUDE = { [EXPORT_EXCLUDE_ATTRIBUTE]: '' };

/**
 * Names of participants who selected the node, shown above it; the color is a token and the name is
 * plain text.
 */
export function PeerTags({ highlights }: PeerTagsProps) {
  if (highlights.length === 0) return null;
  return (
    <ul className="ob-canvas-peer-tags nodrag" {...EXPORT_EXCLUDE}>
      {highlights.map(({ connectionId, name, colorIndex }) => (
        <li
          key={connectionId}
          className={`ob-canvas-peer-tags__item ob-peer-color--${String(colorIndex)}`}
        >
          {name}
        </li>
      ))}
    </ul>
  );
}
