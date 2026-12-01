import type { ChatMessage } from '@omniboard/contracts';
import { memo } from 'react';
import { Avatar } from '../shared/ui/avatar';
import { Button } from '../shared/ui/button';
import { MessageBody, type MessageBodyProps } from './message-body';
import type { OutboxEntry } from './chat-state';
import './message-item.css';

const UNKNOWN_AUTHOR = 'Участник';
const TIME_FORMAT = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
const FULL_FORMAT = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeStyle: 'short' });

type SharedBodyProps = Pick<MessageBodyProps, 'names' | 'cards' | 'selfUserId'>;

interface MessageHeadProps {
  readonly authorName: string;
  readonly createdAt: string;
  readonly isMention: boolean;
}

function MessageHead({ authorName, createdAt, isMention }: MessageHeadProps) {
  const date = new Date(createdAt);
  return (
    <div className="ob-message__head">
      <b className="ob-message__author">{authorName}</b>
      <time className="ob-message__time" dateTime={createdAt} title={FULL_FORMAT.format(date)}>
        {TIME_FORMAT.format(date)}
      </time>
      {isMention && <span className="ob-message__you">Вам</span>}
    </div>
  );
}

export interface MessageItemProps extends SharedBodyProps {
  readonly message: ChatMessage;
}

export const MessageItem = memo(function MessageItem({
  message,
  names,
  cards,
  selfUserId,
}: MessageItemProps) {
  const authorName = names.get(message.authorId) ?? UNKNOWN_AUTHOR;
  const isMention = message.mentions.includes(selfUserId);
  return (
    <li className={isMention ? 'ob-message ob-message--mention' : 'ob-message'}>
      <Avatar name={authorName} decorative />
      <div className="ob-message__main">
        <MessageHead authorName={authorName} createdAt={message.createdAt} isMention={isMention} />
        <MessageBody
          body={message.body}
          mentions={message.mentions}
          cardIds={message.cardIds}
          names={names}
          cards={cards}
          selfUserId={selfUserId}
        />
      </div>
    </li>
  );
});

export interface OutboxItemProps extends SharedBodyProps {
  readonly entry: OutboxEntry;
  readonly onRetry: (clientMessageId: string) => void;
}

/**
 * Own message not yet acknowledged by the server, shown as sending or as failed with a retry
 * action.
 */
export const OutboxItem = memo(function OutboxItem({
  entry,
  names,
  cards,
  selfUserId,
  onRetry,
}: OutboxItemProps) {
  const authorName = names.get(selfUserId) ?? UNKNOWN_AUTHOR;
  const isFailed = entry.status === 'failed';
  return (
    <li className={isFailed ? 'ob-message ob-message--failed' : 'ob-message ob-message--pending'}>
      <Avatar name={authorName} decorative />
      <div className="ob-message__main">
        <MessageHead authorName={authorName} createdAt={entry.createdAt} isMention={false} />
        <MessageBody
          body={entry.body}
          mentions={entry.mentions}
          cardIds={entry.cardIds}
          names={names}
          cards={cards}
          selfUserId={selfUserId}
        />
        {isFailed ? (
          <div className="ob-message__delivery ob-message__delivery--failed" role="alert">
            <span>Не отправлено. {entry.errorMessage}</span>
            <Button
              size="sm"
              onClick={() => {
                onRetry(entry.clientMessageId);
              }}
            >
              Повторить
            </Button>
          </div>
        ) : (
          <p className="ob-message__delivery">Отправляется…</p>
        )}
      </div>
    </li>
  );
});
