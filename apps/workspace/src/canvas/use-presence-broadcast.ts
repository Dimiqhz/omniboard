import { useCallback, useEffect, useMemo, useRef, type MouseEvent } from 'react';
import { useReactFlow, type XYPosition } from '@xyflow/react';
import { CURSOR_COORDINATE_LIMIT, MAX_SELECTION_NODES, type Room } from '@omniboard/contracts';
import { CURSOR_SEND_INTERVAL_MS } from '../board/board-realtime';
import { createLatestThrottle } from '../realtime/latest-throttle';
import { useRealtimeClient } from '../realtime/use-realtime-client';

function clampCoordinate(value: number): number {
  return Math.max(-CURSOR_COORDINATE_LIMIT, Math.min(CURSOR_COORDINATE_LIMIT, value));
}

/**
 * Broadcasts own selection and cursor (canvas coordinates, at most once per
 * `CURSOR_SEND_INTERVAL_MS`) and returns the canvas mouse-move handler. Nothing is sent without a
 * connection.
 */
export function usePresenceBroadcast(
  canvasId: string,
  selectedNodeIds: ReadonlySet<string>,
): (event: MouseEvent<HTMLElement>) => void {
  const client = useRealtimeClient();
  const { screenToFlowPosition } = useReactFlow();
  const room = useMemo<Room>(() => ({ kind: 'canvas', id: canvasId }), [canvasId]);

  const throttle = useMemo(
    () =>
      client === null
        ? null
        : createLatestThrottle<XYPosition>(({ x, y }) => {
            if (client.isConnected()) {
              client.sendCursor(room, clampCoordinate(x), clampCoordinate(y));
            }
          }, CURSOR_SEND_INTERVAL_MS),
    [client, room],
  );
  useEffect(
    () => () => {
      throttle?.cancel();
    },
    [throttle],
  );

  const selectionKey = [...selectedNodeIds].sort().join(',');
  const lastSentKey = useRef('');
  useEffect(() => {
    if (client === null || selectionKey === lastSentKey.current) return;
    lastSentKey.current = selectionKey;
    if (!client.isConnected()) return;
    const nodeIds = selectionKey === '' ? [] : selectionKey.split(',');
    client.sendSelection(room, nodeIds.slice(0, MAX_SELECTION_NODES));
  }, [client, room, selectionKey]);

  return useCallback(
    (event) => {
      throttle?.submit(
        screenToFlowPosition({ x: event.clientX, y: event.clientY }, { snapToGrid: false }),
      );
    },
    [throttle, screenToFlowPosition],
  );
}
