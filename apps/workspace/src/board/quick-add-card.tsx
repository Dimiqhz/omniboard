import { useEffect, useRef, type KeyboardEvent } from 'react';
import { CARD_TITLE_MAX_LENGTH } from '@omniboard/contracts';

export interface QuickAddCardProps {
  readonly columnName: string;
  /**
   * Return true if the card was created (the input is cleared), false to keep the title for
   * editing.
   */
  readonly onSubmit: (title: string) => Promise<boolean>;
  readonly onClose: () => void;
}

/** Quick add: Enter creates a card and keeps the input for the next one, Esc closes it. */
export function QuickAddCard({ columnName, onSubmit, onClose }: QuickAddCardProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const isSubmitting = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const submit = async (input: HTMLInputElement) => {
    const title = input.value.trim();
    if (title === '' || isSubmitting.current) return;
    isSubmitting.current = true;
    try {
      if (await onSubmit(title)) input.value = '';
    } finally {
      isSubmitting.current = false;
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void submit(event.currentTarget);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  };

  return (
    <input
      ref={inputRef}
      className="ob-column__quick-add"
      type="text"
      aria-label={`Название новой карточки в колонке «${columnName}»`}
      placeholder="Название, Enter — создать"
      maxLength={CARD_TITLE_MAX_LENGTH}
      onKeyDown={onKeyDown}
    />
  );
}
