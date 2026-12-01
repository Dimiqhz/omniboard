import type { ChannelSummary, ProjectMember, ProjectSummary } from '@omniboard/contracts';
import { Link } from '../app/link';
import { Button } from '../shared/ui/button';
import { Menu } from '../shared/ui/menu';
import { useAppSelector } from '../store/hooks';
import { chatPath } from './chat-location';
import './channel-list.css';

export type ListStatus = 'loading' | 'error' | 'ready';

export interface ChannelListProps {
  readonly projects: readonly ProjectSummary[];
  readonly projectId: string | null;
  readonly onProjectChange: (projectId: string) => void;
  readonly projectChannels: readonly ChannelSummary[];
  readonly projectStatus: ListStatus;
  readonly directChannels: readonly ChannelSummary[];
  readonly directStatus: ListStatus;
  readonly onRetry: () => void;
  /** Colleagues who can be messaged directly. */
  readonly colleagues: readonly ProjectMember[];
  readonly onOpenDirect: (userId: string) => void;
  readonly activeChannelId: string | null;
}

function Badge({
  unread,
  mentionCount,
}: {
  readonly unread: number;
  readonly mentionCount: number;
}) {
  if (unread === 0 && mentionCount === 0) return null;
  const mentions = mentionCount > 0 ? `, упоминаний: ${String(mentionCount)}` : '';
  return (
    <span className="ob-channel__badge">
      <span aria-hidden="true">{unread}</span>
      {mentionCount > 0 && (
        <b className="ob-channel__mentions" aria-hidden="true">
          @{mentionCount}
        </b>
      )}
      <span className="ob-sr-only">{`Непрочитанных: ${String(unread)}${mentions}`}</span>
    </span>
  );
}

function ChannelItem({
  summary,
  isActive,
}: {
  readonly summary: ChannelSummary;
  readonly isActive: boolean;
}) {
  const live = useAppSelector((state) => state.chat.channels[summary.id]) ?? summary;
  return (
    <li>
      <Link
        to={chatPath(summary.id)}
        className="ob-channel"
        aria-current={isActive ? 'page' : undefined}
      >
        <span className="ob-channel__name">
          {summary.kind === 'project' && (
            <span className="ob-channel__hash" aria-hidden="true">
              #
            </span>
          )}
          {summary.name}
        </span>
        {!isActive && <Badge unread={live.unread} mentionCount={live.mentionCount} />}
      </Link>
    </li>
  );
}

interface SectionProps {
  readonly title: string;
  readonly channels: readonly ChannelSummary[];
  readonly status: ListStatus;
  readonly emptyText: string;
  readonly activeChannelId: string | null;
  readonly onRetry: () => void;
}

function ChannelSection({
  title,
  channels,
  status,
  emptyText,
  activeChannelId,
  onRetry,
}: SectionProps) {
  return (
    <section className="ob-channel-section" aria-label={title}>
      <h2 className="ob-channel-section__title">{title}</h2>
      {status === 'error' && (
        <div role="alert" className="ob-channel-section__note">
          <p>Не удалось загрузить список.</p>
          <Button size="sm" onClick={onRetry}>
            Повторить
          </Button>
        </div>
      )}
      {status === 'loading' && <p className="ob-channel-section__note">Загружаем…</p>}
      {status === 'ready' && channels.length === 0 && (
        <p className="ob-channel-section__note">{emptyText}</p>
      )}
      <ul className="ob-channel-section__list">
        {channels.map((channel) => (
          <ChannelItem
            key={channel.id}
            summary={channel}
            isActive={channel.id === activeChannelId}
          />
        ))}
      </ul>
    </section>
  );
}

export function ChannelList(props: ChannelListProps) {
  const { projects, projectId, onProjectChange, colleagues, onOpenDirect } = props;
  return (
    <nav className="ob-channel-list" aria-label="Каналы">
      {projects.length > 1 && (
        <label className="ob-channel-list__project">
          <span className="ob-channel-list__project-label">Проект</span>
          <select
            className="ob-channel-list__select"
            value={projectId ?? ''}
            onChange={(event) => {
              onProjectChange(event.target.value);
            }}
          >
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <ChannelSection
        title="Каналы проекта"
        channels={props.projectChannels}
        status={props.projectStatus}
        emptyText="В проекте пока нет каналов."
        activeChannelId={props.activeChannelId}
        onRetry={props.onRetry}
      />
      <ChannelSection
        title="Личные сообщения"
        channels={props.directChannels}
        status={props.directStatus}
        emptyText="Личных переписок пока нет."
        activeChannelId={props.activeChannelId}
        onRetry={props.onRetry}
      />
      {colleagues.length > 0 && (
        <Menu
          label="Написать коллеге"
          items={colleagues.map((member) => ({
            id: member.id,
            label: member.displayName,
            onSelect: () => {
              onOpenDirect(member.id);
            },
          }))}
        />
      )}
    </nav>
  );
}
