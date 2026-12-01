import { useSyncExternalStore } from 'react';
import type { ReadableValue } from '../realtime/observable-value';
import type { TypingByChannel } from './chat-realtime';
import './typing-indicator.css';

const NO_NAMES: readonly string[] = [];
const MAX_NAMED = 2;

export function typingText(names: readonly string[]): string {
  const [first, second] = names;
  if (first === undefined) return '';
  if (names.length === 1) return `${first} печатает…`;
  if (second !== undefined && names.length <= MAX_NAMED) return `${first} и ${second} печатают…`;
  return 'Несколько человек печатают…';
}

export interface TypingIndicatorProps {
  readonly typing: ReadableValue<TypingByChannel>;
  readonly channelId: string;
}

/**
 * Line below the timeline that always occupies space, so appearing text does not shift the
 * timeline.
 */
export function TypingIndicator({ typing, channelId }: TypingIndicatorProps) {
  const byChannel = useSyncExternalStore(typing.subscribe, typing.getSnapshot);
  return (
    <p role="status" className="ob-chat-typing">
      {typingText(byChannel.get(channelId) ?? NO_NAMES)}
    </p>
  );
}
