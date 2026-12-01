import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { CHAT_MESSAGE_BODY_MAX_LENGTH, type ProjectMember } from '@omniboard/contracts';
import { Button } from '../shared/ui/button';
import { CardPicker } from './card-picker';
import type { CardRef } from './card-ref';
import type { MessageDraft } from './chat-realtime';
import { buildDraft } from './message-draft';
import { findMentionQuery, insertMention, insertToken } from './mention-query';
import './message-composer.css';

const MAX_SUGGESTIONS = 6;

export interface MessageComposerProps {
  readonly channelName: string;
  /** People who can be mentioned; an empty list disables autocomplete (direct channel). */
  readonly members: readonly ProjectMember[];
  readonly selfUserId: string;
  /** Cards that can be referenced; null means card links are not offered in this channel. */
  readonly cards: readonly CardRef[] | null;
  readonly onSend: (draft: MessageDraft) => void;
  readonly onTyping: () => void;
  /** Called when the card picker opens, so cards can be loaded. */
  readonly onCardPickerOpen: () => void;
}

interface Caret {
  readonly value: string;
  readonly caret: number;
}

export function suggestMembers(
  members: readonly ProjectMember[],
  selfUserId: string,
  query: string,
): ProjectMember[] {
  const needle = query.toLocaleLowerCase('ru');
  return members
    .filter(
      (member) =>
        member.id !== selfUserId && member.displayName.toLocaleLowerCase('ru').includes(needle),
    )
    .slice(0, MAX_SUGGESTIONS);
}

export function MessageComposer({
  channelName,
  members,
  selfUserId,
  cards,
  onSend,
  onTyping,
  onCardPickerOpen,
}: MessageComposerProps) {
  const [value, setValue] = useState('');
  const [caret, setCaret] = useState(0);
  const [mentionNames, setMentionNames] = useState<ReadonlyMap<string, string>>(new Map());
  const [cardKeys, setCardKeys] = useState<ReadonlyMap<string, string>>(new Map());
  const [activeIndex, setActiveIndex] = useState(0);
  const [dismissedStart, setDismissedStart] = useState<number | null>(null);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const pendingCaretRef = useRef<number | null>(null);
  const inputId = useId();
  const listId = useId();

  const query = members.length === 0 ? null : findMentionQuery(value, caret);
  const suggestions =
    query === null || query.start === dismissedStart
      ? []
      : suggestMembers(members, selfUserId, query.text);
  const isListOpen = suggestions.length > 0;
  const activeSuggestion = suggestions[Math.min(activeIndex, suggestions.length - 1)];

  useLayoutEffect(() => {
    const target = pendingCaretRef.current;
    if (target === null || inputRef.current === null) return;
    pendingCaretRef.current = null;
    inputRef.current.focus();
    inputRef.current.setSelectionRange(target, target);
  });

  const apply = ({ value: next, caret: nextCaret }: Caret) => {
    setValue(next);
    setCaret(nextCaret);
    pendingCaretRef.current = nextCaret;
  };

  const pickMention = (member: ProjectMember) => {
    if (query === null) return;
    setMentionNames(new Map(mentionNames).set(member.id, member.displayName));
    setActiveIndex(0);
    apply(insertMention(value, query, caret, member.displayName));
  };

  const pickCard = (card: CardRef) => {
    setCardKeys(new Map(cardKeys).set(card.id, card.key));
    setIsPickerOpen(false);
    apply(insertToken(value, caret, card.key));
  };

  const submit = () => {
    const draft = buildDraft(value, mentionNames, cardKeys);
    if (draft === null) return;
    onSend(draft);
    setValue('');
    setCaret(0);
    setMentionNames(new Map());
    setCardKeys(new Map());
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (isListOpen) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : suggestions.length - 1;
        setActiveIndex((activeIndex + step) % suggestions.length);
        return;
      }
      if ((event.key === 'Enter' || event.key === 'Tab') && activeSuggestion !== undefined) {
        event.preventDefault();
        pickMention(activeSuggestion);
        return;
      }
      if (event.key === 'Escape' && query !== null) {
        event.preventDefault();
        setDismissedStart(query.start);
        return;
      }
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <form
      className="ob-composer"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {isPickerOpen && cards !== null && (
        <CardPicker
          cards={cards}
          onPick={pickCard}
          onClose={() => {
            setIsPickerOpen(false);
          }}
        />
      )}
      <label className="ob-sr-only" htmlFor={inputId}>
        {`Сообщение в канал ${channelName}`}
      </label>
      <div className="ob-composer__field">
        {isListOpen && (
          <ul
            id={listId}
            className="ob-composer__suggestions"
            role="listbox"
            aria-label="Участники"
          >
            {suggestions.map((member) => (
              <li
                key={member.id}
                id={`${listId}-${member.id}`}
                role="option"
                aria-selected={member === activeSuggestion}
                className="ob-composer__suggestion"
                onMouseDown={(event) => {
                  event.preventDefault();
                  pickMention(member);
                }}
              >
                {member.displayName}
              </li>
            ))}
          </ul>
        )}
        <textarea
          ref={inputRef}
          id={inputId}
          className="ob-composer__input"
          rows={2}
          maxLength={CHAT_MESSAGE_BODY_MAX_LENGTH}
          placeholder={`Сообщение в ${channelName}`}
          value={value}
          role="combobox"
          aria-expanded={isListOpen}
          aria-autocomplete="list"
          aria-controls={isListOpen ? listId : undefined}
          aria-activedescendant={
            isListOpen && activeSuggestion !== undefined
              ? `${listId}-${activeSuggestion.id}`
              : undefined
          }
          onChange={(event) => {
            setValue(event.target.value);
            setCaret(event.target.selectionStart);
            setActiveIndex(0);
            if (event.target.value.trim() !== '') onTyping();
          }}
          onSelect={(event) => {
            setCaret(event.currentTarget.selectionStart);
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <div className="ob-composer__actions">
        {cards !== null && (
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={isPickerOpen}
            onClick={() => {
              if (!isPickerOpen) onCardPickerOpen();
              setIsPickerOpen(!isPickerOpen);
            }}
          >
            Карточка
          </Button>
        )}
        <Button type="submit" variant="primary" size="sm">
          Отправить
        </Button>
      </div>
    </form>
  );
}
