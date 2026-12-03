import { useId, useState, type FormEvent } from 'react';
import { CARD_DESCRIPTION_MAX_LENGTH, type Card, type ProjectMember } from '@omniboard/contracts';
import { Button } from '../shared/ui/button';
import { TextField } from '../shared/ui/text-field';
import { useToast } from '../shared/ui/toast-context';
import { useAppSelector } from '../store/hooks';
import { useUpdateCardMutation } from './board-api';
import { describeCardError } from './board-errors';
import { selectIsCardPending } from './board-slice';
import { buildUpdateRequest, draftOf, validateDraft, type CardDraft } from './card-draft';
import { CardLabelsField } from './card-labels-field';

export interface CardFormProps {
  readonly boardId: string;
  readonly card: Card;
  readonly members: readonly ProjectMember[];
  readonly onClose: () => void;
}

const NO_ASSIGNEE = '';

/** Card edit form; sends only changed fields and the version the edits are based on. */
export function CardForm({ boardId, card, members, onClose }: CardFormProps) {
  const isPending = useAppSelector((state) => selectIsCardPending(state, card.id));
  const [updateCard] = useUpdateCardMutation();
  const { showToast } = useToast();
  const [draft, setDraft] = useState<CardDraft | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const descriptionId = useId();
  const assigneeId = useId();

  const current = draft ?? draftOf(card);
  const errors = validateDraft(current);
  const request = buildUpdateRequest(card, current);
  const update = (patch: Partial<CardDraft>) => {
    setDraft({ ...current, ...patch });
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setShowErrors(true);
    if (request === null || Object.keys(errors).length > 0 || isPending) return;
    try {
      await updateCard({ boardId, cardId: card.id, request }).unwrap();
      setDraft(null);
      setShowErrors(false);
      showToast({ text: `Карточка ${card.key} сохранена.` });
    } catch (error) {
      showToast({ text: describeCardError(error, 'update'), tone: 'danger' });
    }
  };

  return (
    <form
      className="ob-card-panel__form"
      noValidate
      onSubmit={(event) => {
        void onSubmit(event);
      }}
    >
      <TextField
        label="Название"
        placeholder="Починить экспорт отчёта в CSV"
        value={current.title}
        {...(showErrors && errors.title !== undefined ? { error: errors.title } : {})}
        onChange={(event) => {
          update({ title: event.target.value });
        }}
      />
      <div className="ob-card-panel__field">
        <label htmlFor={descriptionId} className="ob-card-panel__label">
          Описание
        </label>
        <textarea
          id={descriptionId}
          className="ob-card-panel__textarea"
          rows={6}
          placeholder="Что сделать и как проверить результат"
          value={current.description}
          maxLength={CARD_DESCRIPTION_MAX_LENGTH}
          onChange={(event) => {
            update({ description: event.target.value });
          }}
        />
      </div>
      <div className="ob-card-panel__field">
        <label htmlFor={assigneeId} className="ob-card-panel__label">
          Исполнитель
        </label>
        <select
          id={assigneeId}
          className="ob-card-panel__select"
          value={current.assigneeId ?? NO_ASSIGNEE}
          onChange={(event) => {
            update({ assigneeId: event.target.value === NO_ASSIGNEE ? null : event.target.value });
          }}
        >
          <option value={NO_ASSIGNEE}>не назначен</option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.displayName}
            </option>
          ))}
        </select>
      </div>
      <CardLabelsField
        labels={current.labels}
        onChange={(labels) => {
          update({ labels });
        }}
      />
      <div className="ob-card-panel__actions">
        <Button variant="primary" type="submit" disabled={request === null || isPending}>
          Сохранить
        </Button>
        <Button onClick={onClose}>Закрыть</Button>
      </div>
    </form>
  );
}
