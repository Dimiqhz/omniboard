import { configureStore } from '@reduxjs/toolkit';
import { sessionSlice } from '../auth/session-slice';
import { boardSlice } from '../board/board-slice';
import { canvasSyncSlice } from '../canvas/canvas-sync.slice';
import { createCanvasSyncMiddleware } from '../canvas/canvas-sync-middleware';
import { presenceSlice } from '../canvas/presence.slice';
import { chatSlice } from '../chat/chat-slice';
import type { AuthEnvironment } from '../auth/auth-environment';
import type { RealtimeClient } from '../realtime/realtime-client';
import { api } from './api';
import type { AppExtra } from './app-extra';

export function createAppStore(
  environment: AuthEnvironment,
  getRealtimeClient: () => RealtimeClient | null = () => null,
) {
  const extra: AppExtra = { environment };
  return configureStore({
    reducer: {
      session: sessionSlice.reducer,
      [boardSlice.reducerPath]: boardSlice.reducer,
      [chatSlice.reducerPath]: chatSlice.reducer,
      [canvasSyncSlice.reducerPath]: canvasSyncSlice.reducer,
      [presenceSlice.reducerPath]: presenceSlice.reducer,
      [api.reducerPath]: api.reducer,
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({ thunk: { extraArgument: extra } }).concat(
        api.middleware,
        createCanvasSyncMiddleware({ getClient: getRealtimeClient }),
      ),
  });
}

export type AppStore = ReturnType<typeof createAppStore>;
export type RootState = ReturnType<AppStore['getState']>;
export type AppDispatch = AppStore['dispatch'];
