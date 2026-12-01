import { useState } from 'react';
import { skipToken } from '@reduxjs/toolkit/query';
import type { ChannelSummary } from '@omniboard/contracts';
import { navigate } from '../app/router';
import { useListProjectMembersQuery, useListProjectsQuery } from '../board/board-api';
import { useToast } from '../shared/ui/toast-context';
import { useAppSelector } from '../store/hooks';
import { ChannelList, type ListStatus } from './channel-list';
import {
  useListDirectChannelsQuery,
  useListProjectChannelsQuery,
  useOpenDirectChannelMutation,
} from './chat-api';
import { chatPath } from './chat-location';
import { ChatRoom } from './chat-room';
import { useChatRealtime } from './use-chat-realtime';
import { useSelfUser } from './use-self-user';
import './chat-page.css';

const NO_CHANNELS: readonly ChannelSummary[] = [];

export interface ChatPageProps {
  /** Channel from the URL; null if none is selected. */
  readonly channelId: string | null;
}

interface QueryState {
  readonly isError: boolean;
  readonly isLoading: boolean;
}

function statusOf({ isError, isLoading }: QueryState): ListStatus {
  if (isError) return 'error';
  return isLoading ? 'loading' : 'ready';
}

/** The chat section: project and direct channels on the left, the open channel on the right. */
export function ChatPage({ channelId }: ChatPageProps) {
  const realtime = useChatRealtime();
  const self = useSelfUser();
  const toast = useToast();
  const [chosenProjectId, setChosenProjectId] = useState<string | null>(null);
  const activeChannel = useAppSelector((state) =>
    channelId === null ? undefined : state.chat.channels[channelId],
  );
  const projects = useListProjectsQuery();
  const projectId = chosenProjectId ?? activeChannel?.projectId ?? projects.data?.[0]?.id ?? null;
  const projectChannels = useListProjectChannelsQuery(projectId ?? skipToken, {
    refetchOnMountOrArgChange: true,
  });
  const directChannels = useListDirectChannelsQuery(undefined, { refetchOnMountOrArgChange: true });
  const members = useListProjectMembersQuery(projectId ?? skipToken);
  const [openDirect] = useOpenDirectChannelMutation();

  const projectStatus: ListStatus =
    projectId === null ? statusOf(projects) : statusOf(projectChannels);
  const directStatus = statusOf(directChannels);
  const memberList = members.data ?? [];
  const boardIds = (projects.data ?? [])
    .filter(
      (project) => activeChannel?.kind !== 'project' || project.id === activeChannel.projectId,
    )
    .flatMap((project) => project.boards.map((board) => board.id));

  const retry = () => {
    if (projects.isError) void projects.refetch();
    if (projectChannels.isError) void projectChannels.refetch();
    if (directChannels.isError) void directChannels.refetch();
  };

  const openDirectChannel = (userId: string) => {
    openDirect(userId)
      .unwrap()
      .then(
        (channel) => {
          navigate(chatPath(channel.id));
        },
        () => {
          toast.showToast({
            text: 'Не удалось открыть переписку. Повторите попытку.',
            tone: 'danger',
          });
        },
      );
  };

  const isLookingUp = projectStatus === 'loading' || directStatus === 'loading';

  return (
    <div className="ob-chat">
      <ChannelList
        projects={projects.data ?? []}
        projectId={projectId}
        onProjectChange={setChosenProjectId}
        projectChannels={projectChannels.data ?? NO_CHANNELS}
        projectStatus={projectStatus}
        directChannels={directChannels.data ?? NO_CHANNELS}
        directStatus={directStatus}
        onRetry={retry}
        colleagues={memberList.filter((member) => member.id !== self.id)}
        onOpenDirect={openDirectChannel}
        activeChannelId={channelId}
      />
      <section className="ob-chat__room" aria-labelledby="ob-chat-title">
        {activeChannel === undefined ? (
          <div className="ob-chat__empty">
            <h1 id="ob-chat-title" className="ob-chat__empty-title">
              Чат
            </h1>
            <p>{emptyText(channelId, isLookingUp)}</p>
          </div>
        ) : (
          <ChatRoom
            key={activeChannel.id}
            channel={activeChannel}
            realtime={realtime}
            self={self}
            members={memberList}
            boardIds={boardIds}
          />
        )}
      </section>
    </div>
  );
}

function emptyText(channelId: string | null, isLookingUp: boolean): string {
  if (channelId === null) return 'Выберите канал слева или напишите коллеге.';
  return isLookingUp
    ? 'Загружаем каналы…'
    : 'Канал не найден. Выберите другой проект или канал слева.';
}
