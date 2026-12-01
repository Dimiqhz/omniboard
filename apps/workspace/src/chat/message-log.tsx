import {
  useEffect,
  useLayoutEffect,
  useMemo,
  memo,
  useRef,
  type ComponentProps,
  type UIEvent,
} from 'react';
import { Button } from '../shared/ui/button';
import { useAppSelector } from '../store/hooks';
import type { CardRef } from './card-ref';
import type { ChatRealtime } from './chat-realtime';
import { lastSeqOf } from './chat-state';
import { MessageItem, OutboxItem } from './message-item';
import './message-log.css';

const BOTTOM_THRESHOLD_PX = 48;
const TOP_THRESHOLD_PX = 120;

export interface MessageLogProps {
  readonly channelId: string;
  readonly channelName: string;
  readonly realtime: ChatRealtime;
  readonly names: ReadonlyMap<string, string>;
  readonly cards: ReadonlyMap<string, CardRef>;
  readonly selfUserId: string;
}

function isNearBottom(element: HTMLElement): boolean {
  return element.scrollHeight - element.scrollTop - element.clientHeight <= BOTTOM_THRESHOLD_PX;
}

const MessageItemWithDivider = memo(function MessageItemWithDivider({
  startsNew,
  ...item
}: { readonly startsNew: boolean } & ComponentProps<typeof MessageItem>) {
  return (
    <>
      {startsNew && (
        <li className="ob-message-log__new">
          <span>Новые сообщения</span>
        </li>
      )}
      <MessageItem {...item} />
    </>
  );
});

/**
 * Channel timeline that keeps the scroll position when older messages are prepended, follows new
 * messages while the reader is at the bottom, and reports them read when the last one is visible.
 */
export function MessageLog({
  channelId,
  channelName,
  realtime,
  names,
  cards,
  selfUserId,
}: MessageLogProps) {
  const timeline = useAppSelector((state) => state.chat.timelines[channelId]);
  const outbox = useAppSelector((state) => state.chat.outbox);
  const dividerAfterSeq = useAppSelector((state) => state.chat.dividerAfterSeq[channelId]);
  const logRef = useRef<HTMLOListElement>(null);
  const isAtBottomRef = useRef(true);
  const previousRef = useRef<{
    firstSeq: number;
    lastSeq: number;
    height: number;
    count: number;
  } | null>(null);

  const messages = timeline?.messages;
  const pending = useMemo(
    () => outbox.filter((entry) => entry.channelId === channelId),
    [outbox, channelId],
  );
  const lastSeq = timeline === undefined ? 0 : lastSeqOf(timeline);
  const firstSeq = messages?.[0]?.seq ?? 0;
  const pendingCount = pending.length;

  const reportVisible = () => {
    const element = logRef.current;
    if (element === null || lastSeq === 0) return;
    if (document.visibilityState === 'visible' && isNearBottom(element)) {
      realtime.markRead(channelId, lastSeq);
    }
  };

  useLayoutEffect(() => {
    const element = logRef.current;
    if (element === null || timeline?.status !== 'ready') return;
    const previous = previousRef.current;
    const hasNewTail =
      previous !== null && (lastSeq > previous.lastSeq || pendingCount > previous.count);
    if (previous === null || (hasNewTail && isAtBottomRef.current)) {
      element.scrollTop = element.scrollHeight;
    } else if (firstSeq < previous.firstSeq) {
      element.scrollTop += element.scrollHeight - previous.height;
    }
    previousRef.current = { firstSeq, lastSeq, height: element.scrollHeight, count: pendingCount };
    isAtBottomRef.current = isNearBottom(element);
  }, [timeline?.status, firstSeq, lastSeq, pendingCount]);

  useEffect(reportVisible);

  useEffect(() => {
    const onVisibility = () => {
      reportVisible();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  });

  const onScroll = (event: UIEvent<HTMLOListElement>) => {
    const element = event.currentTarget;
    isAtBottomRef.current = isNearBottom(element);
    if (element.scrollTop <= TOP_THRESHOLD_PX) realtime.loadOlder(channelId);
    reportVisible();
  };

  if (timeline === undefined || timeline.status === 'loading') {
    return (
      <p role="status" className="ob-message-log__note">
        Загружаем сообщения…
      </p>
    );
  }
  if (timeline.status === 'failed') {
    return (
      <div role="alert" className="ob-message-log__note">
        <p>Не удалось загрузить сообщения. Проверьте соединение и повторите попытку.</p>
        <Button
          variant="primary"
          onClick={() => {
            realtime.reloadChannel(channelId);
          }}
        >
          Повторить
        </Button>
      </div>
    );
  }

  const isEmpty = timeline.messages.length === 0 && pending.length === 0;
  return (
    <div className="ob-message-log">
      {timeline.hasMoreBefore && (
        <div className="ob-message-log__older">
          <Button
            size="sm"
            disabled={timeline.isLoadingOlder}
            onClick={() => {
              realtime.loadOlder(channelId);
            }}
          >
            {timeline.isLoadingOlder ? 'Загружаем…' : 'Показать более ранние'}
          </Button>
        </div>
      )}
      {isEmpty && (
        <p className="ob-message-log__note">В канале пока нет сообщений. Напишите первое.</p>
      )}
      <ol
        ref={logRef}
        className="ob-message-log__list"
        role="log"
        aria-label={`Сообщения канала ${channelName}`}
        onScroll={onScroll}
      >
        {timeline.messages.map((message, index) => {
          const previous = timeline.messages[index - 1];
          const startsNew =
            dividerAfterSeq !== undefined &&
            dividerAfterSeq !== null &&
            message.seq > dividerAfterSeq &&
            (previous === undefined || previous.seq <= dividerAfterSeq);
          return (
            <MessageItemWithDivider
              key={message.id}
              startsNew={startsNew}
              message={message}
              names={names}
              cards={cards}
              selfUserId={selfUserId}
            />
          );
        })}
        {pending.map((entry) => (
          <OutboxItem
            key={entry.clientMessageId}
            entry={entry}
            names={names}
            cards={cards}
            selfUserId={selfUserId}
            onRetry={realtime.retry}
          />
        ))}
      </ol>
    </div>
  );
}
