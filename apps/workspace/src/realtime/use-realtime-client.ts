import { useContext } from 'react';
import type { RealtimeClient } from './realtime-client';
import { RealtimeContext } from './realtime-context';

export function useRealtimeClient(): RealtimeClient | null {
  return useContext(RealtimeContext);
}
