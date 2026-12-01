import { configureStore } from '@reduxjs/toolkit';
import { sessionSlice } from '../auth/session-slice';
import { boardSlice } from '../board/board-slice';
import { chatSlice } from '../chat/chat-slice';
import type { AuthEnvironment } from '../auth/auth-environment';
import { api } from './api';
import type { AppExtra } from './app-extra';

export function createAppStore(environment: AuthEnvironment) {
  const extra: AppExtra = { environment };
  return configureStore({
    reducer: {
      session: sessionSlice.reducer,
      [boardSlice.reducerPath]: boardSlice.reducer,
      [chatSlice.reducerPath]: chatSlice.reducer,
      [api.reducerPath]: api.reducer,
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({ thunk: { extraArgument: extra } }).concat(api.middleware),
  });
}

export type AppStore = ReturnType<typeof createAppStore>;
export type RootState = ReturnType<AppStore['getState']>;
export type AppDispatch = AppStore['dispatch'];
