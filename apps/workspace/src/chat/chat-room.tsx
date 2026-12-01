import { useEffect, useMemo, useState } from 'react';
import type { ChannelSummary, ProjectMember } from '@omniboard/contracts';
import { useAppSelector } from '../store/hooks';
import type { ChatRealtime } from './chat-realtime';
import { MessageComposer } from './message-composer';
import { MessageLog } from './message-log';
import { TypingIndicator } from './typing-indicator';
import { useBoardCards } from './use-board-cards';
import type { SelfUser } from './use-self-user';
import './chat-room.css';

export interface ChatRoomProps {
  readonly channel: ChannelSummary;
  readonly realtime: ChatRealtime;
  readonly self: SelfUser;
  /**
   * Members of the channel's project, used for author names; for a direct channel, members of the
   * selected project.
   */
  readonly members: readonly ProjectMember[];
  /** Boards whose cards can be inserted and opened through links. */
  readonly boardIds: readonly string[];
}

function namesOf(
  peerUserId: string | null,
  peerName: string,
  members: readonly ProjectMember[],
  self: SelfUser,
): Map<string, string> {
  const names = new Map(members.map((member) => [member.id, member.displayName] as const));
  if (peerUserId !== null) names.set(peerUserId, peerName);
  names.set(self.id, self.displayName);
  return names;
}

/**
 * The open channel: header, timeline, typing indicator and composer. The room is joined for the
 * lifetime of the component.
 */
export function ChatRoom({ channel, realtime, self, members, boardIds }: ChatRoomProps) {
  const [isPickerWanted, setIsPickerWanted] = useState(false);
  const hasCardLinks = useAppSelector(
    (state) =>
      state.chat.timelines[channel.id]?.messages.some((message) => message.cardIds.length > 0) ??
      false,
  );
  const cards = useBoardCards(boardIds, isPickerWanted || hasCardLinks);
  const cardsById = useMemo(() => new Map(cards.map((card) => [card.id, card] as const)), [cards]);
  const { peerUserId, name: channelName } = channel;
  const names = useMemo(
    () => namesOf(peerUserId, channelName, members, self),
    [peerUserId, channelName, members, self],
  );
  const isDirect = channel.kind === 'direct';
  const title = isDirect ? channel.name : `#${channel.name}`;

  useEffect(() => {
    realtime.openChannel(channel.id);
    return () => {
      realtime.closeChannel();
    };
  }, [realtime, channel.id]);

  return (
    <div className="ob-chat-room">
      <header className="ob-chat-room__header">
        <h1 id="ob-chat-title" className="ob-chat-room__title">
          <span className="ob-sr-only">Чат:</span> {title}
        </h1>
      </header>
      <MessageLog
        channelId={channel.id}
        channelName={title}
        realtime={realtime}
        names={names}
        cards={cardsById}
        selfUserId={self.id}
      />
      <TypingIndicator typing={realtime.typing} channelId={channel.id} />
      <MessageComposer
        channelName={title}
        members={isDirect ? [] : members}
        selfUserId={self.id}
        cards={boardIds.length === 0 ? null : cards}
        onSend={(draft) => {
          realtime.send(channel.id, draft);
        }}
        onTyping={() => {
          realtime.notifyTyping(channel.id);
        }}
        onCardPickerOpen={() => {
          setIsPickerWanted(true);
        }}
      />
    </div>
  );
}
