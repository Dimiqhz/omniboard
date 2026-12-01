import { createContext } from 'react';
import type { RealtimeClient } from './realtime-client';

/** The application's realtime client; null when there is no connection. */
export const RealtimeContext = createContext<RealtimeClient | null>(null);
