import {
  cardDescriptionSchema,
  cardLabelSchema,
  cardTitleSchema,
  CARD_LABELS_MAX_COUNT,
  type Card,
  type UpdateCardRequest,
} from '@omniboard/contracts';

/** Unsaved card edits in the side panel. */
export interface CardDraft {
  readonly title: string;
  readonly description: string;
  readonly assigneeId: string | null;
  readonly labels: readonly string[];
}

export function draftOf(card: Card): CardDraft {
  return {
    title: card.title,
    description: card.description,
    assigneeId: card.assigneeId,
    labels: card.labels,
  };
}

export interface DraftErrors {
  readonly title?: string;
  readonly description?: string;
}

export function validateDraft(draft: CardDraft): DraftErrors {
  const errors: { title?: string; description?: string } = {};
  if (!cardTitleSchema.safeParse(draft.title).success) {
    errors.title = 'Название нужно: от 1 до 200 символов.';
  }
  if (!cardDescriptionSchema.safeParse(draft.description).success) {
    errors.description = 'Описание слишком длинное: не больше 10 000 символов.';
  }
  return errors;
}

/**
 * Checks whether a label can be added (length, duplicate, label count); the returned text is the
 * refusal reason.
 */
export function checkNewLabel(
  existing: readonly string[],
  input: string,
): { readonly label: string } | { readonly reason: string } {
  const parsed = cardLabelSchema.safeParse(input);
  if (!parsed.success) return { reason: 'Метка: от 1 до 32 символов.' };
  if (existing.includes(parsed.data)) return { reason: 'Такая метка уже есть.' };
  if (existing.length >= CARD_LABELS_MAX_COUNT) {
    return { reason: `Меток не больше ${String(CARD_LABELS_MAX_COUNT)}.` };
  }
  return { label: parsed.data };
}

function sameLabels(first: readonly string[], second: readonly string[]): boolean {
  return first.length === second.length && first.every((label, index) => label === second[index]);
}

/**
 * Builds the save request with only changed fields and the version the edits are based on, or null
 * if nothing changed. The title is compared after trimming, as the server does.
 */
export function buildUpdateRequest(card: Card, draft: CardDraft): UpdateCardRequest | null {
  const title = draft.title.trim();
  const changes = {
    ...(title !== card.title ? { title } : {}),
    ...(draft.description !== card.description ? { description: draft.description } : {}),
    ...(draft.assigneeId !== card.assigneeId ? { assigneeId: draft.assigneeId } : {}),
    ...(!sameLabels(draft.labels, card.labels) ? { labels: [...draft.labels] } : {}),
  };
  if (Object.keys(changes).length === 0) return null;
  return { ...changes, expectedVersion: card.version };
}
