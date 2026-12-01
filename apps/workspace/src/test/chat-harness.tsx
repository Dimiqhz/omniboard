import { render } from '@testing-library/react';
import { act } from 'react';
import { Provider } from 'react-redux';
import { sessionRefreshed } from '../auth/session-slice';
import { ChatPage } from '../chat/chat-page';
import { RealtimeContext } from '../realtime/realtime-context';
import { createRealtimeClient } from '../realtime/realtime-client';
import { ToastProvider } from '../shared/ui/toast-provider';
import { createAppStore } from '../store/store';
import { SESSION } from './auth-fixtures';
import { createChatApi, type ChatApiOptions } from './chat-fixtures';
import { createFakeConnection } from './fake-socket';

/** Creates a signed-in store, a realtime client on a fake socket and a chat API on a fake fetch. */
export function createChatWorld(options: ChatApiOptions = {}) {
  const api = createChatApi(options);
  const connection = createFakeConnection();
  const client = createRealtimeClient({
    url: api.environment.apiOrigin,
    getAccessToken: () => 'token',
    refreshAccess: () => Promise.resolve(true),
    connect: connection.connector,
  });
  const store = createAppStore(api.environment);
  store.dispatch(sessionRefreshed(SESSION));
  const serverEmits = (event: string, payload: unknown) => {
    act(() => {
      connection.socket.serverEmits(event, payload);
    });
  };
  const serverConnects = () => {
    act(() => {
      connection.socket.serverConnects();
    });
  };
  return { api, ...connection, client, store, serverEmits, serverConnects };
}

export type ChatWorld = ReturnType<typeof createChatWorld>;

export function renderChatPage(world: ChatWorld, channelId: string | null) {
  return render(
    <Provider store={world.store}>
      <RealtimeContext.Provider value={world.client}>
        <ToastProvider>
          <ChatPage channelId={channelId} />
        </ToastProvider>
      </RealtimeContext.Provider>
    </Provider>,
  );
}
