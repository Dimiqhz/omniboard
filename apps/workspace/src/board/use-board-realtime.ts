import { useEffect, useMemo } from 'react';
import { useRealtimeClient } from '../realtime/use-realtime-client';
import { useAppDispatch } from '../store/hooks';
import { createBoardRealtime, type BoardRealtime } from './board-realtime';

/** Connects the board to realtime for the page lifetime; returns null without a client (tests). */
export function useBoardRealtime(boardId: string): BoardRealtime | null {
  const client = useRealtimeClient();
  const dispatch = useAppDispatch();
  const realtime = useMemo(
    () => (client === null ? null : createBoardRealtime({ boardId, client, dispatch })),
    [client, boardId, dispatch],
  );

  useEffect(() => {
    realtime?.start();
    return () => {
      realtime?.dispose();
    };
  }, [realtime]);

  return realtime;
}
