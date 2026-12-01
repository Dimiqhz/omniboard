import type { ProjectMember } from '@omniboard/contracts';
import { useAppSelector } from '../store/hooks';
import { selectCard } from './board-selectors';
import { CardFace } from './card-face';

export interface DraggedCardProps {
  readonly boardId: string;
  readonly cardId: string;
  readonly membersById: ReadonlyMap<string, ProjectMember>;
}

/** The card copy that follows the pointer; the original stays in its column until the drop. */
export function DraggedCard({ boardId, cardId, membersById }: DraggedCardProps) {
  const card = useAppSelector((state) => selectCard(state, boardId, cardId));
  if (card === undefined) return null;
  const assigneeName =
    card.assigneeId === null ? null : (membersById.get(card.assigneeId)?.displayName ?? null);
  return (
    <div className="ob-card ob-card--overlay">
      <div className="ob-card__open">
        <CardFace card={card} assigneeName={assigneeName} />
      </div>
    </div>
  );
}
