import type { Card } from '@omniboard/contracts';
import { Avatar } from '../shared/ui/avatar';
import { shortName } from './board-format';

export interface CardFaceProps {
  readonly card: Card;
  /** Assignee name; null if unassigned or the member is not loaded yet. */
  readonly assigneeName: string | null;
}

/**
 * Card content (key, title, assignee, labels), shared by the card in a column and the dragged copy.
 */
export function CardFace({ card, assigneeName }: CardFaceProps) {
  return (
    <>
      <span className="ob-card__key">{card.key}</span>
      <span className="ob-card__title">{card.title}</span>
      <span className="ob-card__meta">
        {assigneeName !== null && (
          <span className="ob-card__who">
            <Avatar name={assigneeName} size="sm" decorative />
            <span>{shortName(assigneeName)}</span>
          </span>
        )}
        {card.labels.length > 0 && (
          <span className="ob-card__labels">
            {card.labels.map((label) => (
              <span key={label} className="ob-card__label">
                {label}
              </span>
            ))}
          </span>
        )}
      </span>
    </>
  );
}
