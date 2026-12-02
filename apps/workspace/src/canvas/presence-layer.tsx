import { ViewportPortal } from '@xyflow/react';
import { classNames } from '../shared/ui/class-names';
import { peopleLabel } from '../board/board-presence';
import { PresenceStack, type PresenceUser } from '../shared/ui/presence-stack';
import { EXPORT_EXCLUDE_ATTRIBUTE } from './export-canvas-image';
import { peerColorIndex } from './peer-color';
import type { CanvasPeer } from './presence.slice';

const EXPORT_EXCLUDE = { [EXPORT_EXCLUDE_ATTRIBUTE]: '' };

export interface PresenceLayerProps {
  readonly peers: readonly CanvasPeer[];
}

/**
 * Other participants' cursors in canvas coordinates, moving with the React Flow viewport. Hidden
 * from screen readers.
 */
export function PresenceLayer({ peers }: PresenceLayerProps) {
  return (
    <ViewportPortal>
      <div className="ob-canvas-cursors" aria-hidden="true" {...EXPORT_EXCLUDE}>
        {peers.map(({ connectionId, userId, displayName, cursor }) =>
          cursor === null ? null : (
            <div
              key={connectionId}
              className={classNames(
                'ob-canvas-cursors__item',
                `ob-peer-color--${String(peerColorIndex(userId))}`,
              )}
              style={{ transform: `translate(${String(cursor.x)}px, ${String(cursor.y)}px)` }}
            >
              <span className="ob-canvas-cursors__pointer" />
              <span className="ob-canvas-cursors__name">{displayName}</span>
            </div>
          ),
        )}
      </div>
    </ViewportPortal>
  );
}

export interface CanvasParticipantsProps {
  readonly peers: readonly CanvasPeer[];
}

/**
 * Header avatar stack of people on the canvas, one entry per person; hidden when you are the only
 * one.
 */
export function CanvasParticipants({ peers }: CanvasParticipantsProps) {
  const users = [...new Map(peers.map((peer) => [peer.userId, peer])).values()].map(
    (peer): PresenceUser => ({ id: peer.userId, name: peer.displayName }),
  );
  if (users.length < 2) return null;
  return <PresenceStack users={users} label={`Сейчас на схеме: ${peopleLabel(users.length)}`} />;
}
