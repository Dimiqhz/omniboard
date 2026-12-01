import { useDroppable } from '@dnd-kit/core';
import type { MutableRefObject, ReactNode } from 'react';
import { classNames } from '../shared/ui/class-names';

export interface ColumnDropZoneProps {
  readonly columnId: string;
  /** The scrollable element, also needed by the list virtualizer. */
  readonly scrollRef: MutableRefObject<HTMLDivElement | null>;
  readonly children: ReactNode;
}

/**
 * Column drop zone. dnd-kit re-renders its context readers on every zone registration, so this
 * holds only the hook and wrapper, and ready-made content is not re-rendered.
 */
export function ColumnDropZone({ columnId, scrollRef, children }: ColumnDropZoneProps) {
  const { setNodeRef, isOver } = useDroppable({ id: columnId });
  return (
    <div
      ref={(element) => {
        scrollRef.current = element;
        setNodeRef(element);
      }}
      className={classNames('ob-card-list', isOver && 'ob-card-list--over')}
    >
      {children}
    </div>
  );
}
