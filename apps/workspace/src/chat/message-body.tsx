import { Fragment } from 'react';
import { Link } from '../app/link';
import { boardPath } from '../board/board-location';
import type { CardRef } from './card-ref';
import { splitMessageBody, type MessageToken } from './message-segments';
import './message-body.css';

export interface MessageBodyProps {
  readonly body: string;
  readonly mentions: readonly string[];
  readonly cardIds: readonly string[];
  /** Display names by user id; a mention is matched in the text as `@Name`. */
  readonly names: ReadonlyMap<string, string>;
  /** Cards by id; a reference without an entry stays plain text. */
  readonly cards: ReadonlyMap<string, CardRef>;
  readonly selfUserId: string;
}

function tokensOf({ mentions, cardIds, names, cards }: MessageBodyProps): MessageToken[] {
  const tokens: MessageToken[] = [];
  for (const userId of mentions) {
    const name = names.get(userId);
    if (name !== undefined) tokens.push({ kind: 'mention', text: `@${name}`, userId });
  }
  for (const cardId of cardIds) {
    const card = cards.get(cardId);
    if (card !== undefined) tokens.push({ kind: 'card', text: card.key, cardId });
  }
  return tokens;
}

/**
 * Renders a message body as React elements: text, mentions and card links. Text is inserted as text
 * nodes, never markup, and links are built only from server-provided board and card ids, not from
 * the message text.
 */
export function MessageBody(props: MessageBodyProps) {
  const segments = splitMessageBody(props.body, tokensOf(props));
  return (
    <p className="ob-message-body">
      {segments.map((segment, index) => {
        if (segment.kind === 'text') return <Fragment key={index}>{segment.text}</Fragment>;
        if (segment.kind === 'mention') {
          const isSelf = segment.userId === props.selfUserId;
          return (
            <span
              key={index}
              className={
                isSelf
                  ? 'ob-message-body__mention ob-message-body__mention--self'
                  : 'ob-message-body__mention'
              }
            >
              {segment.text}
            </span>
          );
        }
        const card = props.cards.get(segment.cardId);
        if (card === undefined) return <Fragment key={index}>{segment.text}</Fragment>;
        return (
          <Link
            key={index}
            to={boardPath(card.boardId, card.id)}
            className="ob-message-body__card"
            title={card.title}
          >
            {segment.text}
          </Link>
        );
      })}
    </p>
  );
}
