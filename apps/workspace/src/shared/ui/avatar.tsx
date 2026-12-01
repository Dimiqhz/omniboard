import { classNames } from './class-names';
import './avatar.css';

export type AvatarSize = 'sm' | 'md' | 'lg';

export interface AvatarProps {
  readonly name: string;
  readonly size?: AvatarSize;
  /** Hides the avatar from screen readers when the adjacent name is already read. */
  readonly decorative?: boolean;
}

const MAX_INITIALS = 2;
const UNKNOWN_INITIALS = '?';

/** Returns initials from the first letters of the name's words, or `?` for an empty name. */
export function initialsOf(name: string): string {
  const letters = name
    .split(/\s+/u)
    .filter((word) => word !== '')
    .slice(0, MAX_INITIALS)
    .map((word) => Array.from(word)[0] ?? '');
  return letters.length === 0 ? UNKNOWN_INITIALS : letters.join('').toLocaleUpperCase('ru');
}

export function Avatar({ name, size = 'md', decorative = false }: AvatarProps) {
  return (
    <span
      className={classNames('ob-avatar', `ob-avatar--${size}`)}
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': name })}
      title={name}
    >
      {initialsOf(name)}
    </span>
  );
}
