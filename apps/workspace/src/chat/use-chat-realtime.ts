import { useEffect, useMemo } from 'react';
import { useRealtimeClient } from '../realtime/use-realtime-client';
import type { RealtimeClient } from '../realtime/realtime-client';
import { useAppStore } from '../store/hooks';
import { createChatRealtime, type ChatRealtime } from './chat-realtime';
import { useSelfUser } from './use-self-user';

const NEVER_CONNECTED = (): boolean => false;
const NOTHING = (): void => undefined;

const OFFLINE_CLIENT: RealtimeClient = {
  start: NOTHING,
  stop: NOTHING,
  isConnected: NEVER_CONNECTED,
  subscribe: () => NOTHING,
  joinRoom: NOTHING,
  joinRoomAcknowledged: () => new Promise(NOTHING),
  leaveRoom: NOTHING,
  sendCursor: NOTHING,
  sendChatMessage: () => new Promise(NOTHING),
  sendTyping: NOTHING,
  sendCanvasOperation: () => new Promise(NOTHING),
  sendSelection: NOTHING,
};

/** Connects the chat to realtime for the lifetime of the page. */
export function useChatRealtime(): ChatRealtime {
  const client = useRealtimeClient() ?? OFFLINE_CLIENT;
  const store = useAppStore();
  const { id: selfUserId } = useSelfUser();
  const realtime = useMemo(
    () =>
      createChatRealtime({
        client,
        dispatch: store.dispatch,
        getState: () => store.getState(),
        selfUserId,
      }),
    [client, store, selfUserId],
  );

  useEffect(() => {
    realtime.start();
    return () => {
      realtime.dispose();
    };
  }, [realtime]);

  return realtime;
}
