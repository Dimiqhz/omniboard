import { useSyncExternalStore } from 'react';
import { PresenceStack } from '../shared/ui/presence-stack';
import type { BoardRealtime } from './board-realtime';

const FEW_PEOPLE_MAX = 4;
const REMAINDER_FEW = 10;
const REMAINDER_TEEN = 100;

/** Returns the people count with the correct Russian plural form. */
export function peopleLabel(count: number): string {
  const lastDigit = count % REMAINDER_FEW;
  const isTeen = count % REMAINDER_TEEN >= 11 && count % REMAINDER_TEEN <= 14;
  if (!isTeen && lastDigit === 1) return `${String(count)} человек`;
  if (!isTeen && lastDigit >= 2 && lastDigit <= FEW_PEOPLE_MAX) return `${String(count)} человека`;
  return `${String(count)} человек`;
}

export interface BoardPresenceProps {
  readonly realtime: BoardRealtime;
}

/** Avatar stack of people currently on the board; hidden when you are the only one. */
export function BoardPresence({ realtime }: BoardPresenceProps) {
  const users = useSyncExternalStore(realtime.presence.subscribe, realtime.presence.getSnapshot);
  if (users.length < 2) return null;
  return <PresenceStack users={users} label={`Сейчас на доске: ${peopleLabel(users.length)}`} />;
}
