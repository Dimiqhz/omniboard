import { Avatar } from './avatar';
import './presence-stack.css';

export interface PresenceUser {
  readonly id: string;
  readonly name: string;
}

export interface PresenceStackProps {
  readonly users: readonly PresenceUser[];
  /** Accessible name of the group. */
  readonly label: string;
  /** Number of avatars to show; the rest collapse into `+N`. */
  readonly maxVisible?: number;
}

const DEFAULT_MAX_VISIBLE = 4;

export function PresenceStack({
  users,
  label,
  maxVisible = DEFAULT_MAX_VISIBLE,
}: PresenceStackProps) {
  const visible = users.slice(0, maxVisible);
  const hiddenCount = users.length - visible.length;

  return (
    <div className="ob-presence-stack" role="group" aria-label={label}>
      {visible.map((user) => (
        <Avatar key={user.id} name={user.name} size="md" decorative />
      ))}
      {hiddenCount > 0 && <span className="ob-presence-stack__more">+{hiddenCount}</span>}
    </div>
  );
}
