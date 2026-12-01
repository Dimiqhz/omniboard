import { useSyncExternalStore } from 'react';
import type { BoardRealtime } from './board-realtime';
import './board-cursors.css';

export interface BoardCursorsProps {
  readonly realtime: BoardRealtime;
}

/**
 * Overlay of other participants' cursors; it has its own store subscription, so cursor movement
 * re-renders only this layer. Hidden from screen readers.
 */
export function BoardCursors({ realtime }: BoardCursorsProps) {
  const cursors = useSyncExternalStore(realtime.cursors.subscribe, realtime.cursors.getSnapshot);
  return (
    <div className="ob-board-cursors" aria-hidden="true">
      {cursors.map((cursor) => (
        <div
          key={cursor.connectionId}
          className="ob-board-cursors__item"
          style={{ transform: `translate(${String(cursor.x)}px, ${String(cursor.y)}px)` }}
        >
          <span className="ob-board-cursors__pointer" />
          <span className="ob-board-cursors__name">{cursor.name}</span>
        </div>
      ))}
    </div>
  );
}
