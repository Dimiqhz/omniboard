import { LimitExceededError } from '../errors/limit-exceeded.error.js';
import { NotFoundError } from '../errors/not-found.error.js';
import { VersionConflictError } from '../errors/version-conflict.error.js';
import { Column } from '../column/column.js';
import { normalizeName } from '../name/normalize-name.js';
import { normalizeLabels } from './card-labels.js';
import { CardCreated } from './card-created.event.js';
import { CardDeleted } from './card-deleted.event.js';
import { CardMoved } from './card-moved.event.js';
import { CardUpdated } from './card-updated.event.js';

/**
 * Mirrors `CARD_TITLE_MAX_LENGTH` in `packages/contracts` (the domain must not import contracts).
 */
export const CARD_TITLE_MAX_LENGTH = 200;
export const MAX_CARDS_PER_BOARD = 5000;
const CARD_TITLE_SUBJECT = 'Card title';
const INITIAL_VERSION = 1;
/** Marks a card that is not stored yet; the repository assigns the number on insert. */
export const UNNUMBERED = 0;

export interface CardProps {
  readonly id: string;
  readonly boardId: string;
  readonly columnId: string;
  readonly title: string;
  readonly description: string;
  readonly rank: string;
  /** Sequence number within the project; `UNNUMBERED` until the card is stored. */
  readonly number?: number;
  /** Key of the project that owns the board; absent until the card is stored or loaded. */
  readonly projectKey?: string;
  /** Absent means no assignee. */
  readonly assigneeId?: string | null;
  /** Absent means no labels. */
  readonly labels?: readonly string[];
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface NewCard {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly assigneeId: string | null;
  readonly labels: readonly string[];
  readonly rank: string;
  readonly now: Date;
}

/** Where a card lands: the target column and the current fill of that column and its board. */
export interface CardPlacement {
  readonly column: Column;
  readonly cardsInColumn: number;
  readonly cardsInBoard: number;
}

export interface CardChanges {
  readonly title?: string;
  readonly description?: string;
  /**
   * `null` clears the assignee; the caller must have checked that a user belongs to the
   * organization.
   */
  readonly assigneeId?: string | null;
  readonly labels?: readonly string[];
}

/** Immutable: every change returns the next state (version + 1) and the events it produced. */
export class Card {
  readonly id: string;
  readonly boardId: string;
  readonly columnId: string;
  readonly title: string;
  readonly description: string;
  readonly rank: string;
  readonly number: number;
  readonly projectKey: string;
  readonly assigneeId: string | null;
  readonly labels: readonly string[];
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;

  /** Rehydrates trusted stored state; create new cards with {@link Card.create}. */
  constructor(props: CardProps) {
    this.id = props.id;
    this.boardId = props.boardId;
    this.columnId = props.columnId;
    this.title = props.title;
    this.description = props.description;
    this.rank = props.rank;
    this.number = props.number ?? UNNUMBERED;
    this.projectKey = props.projectKey ?? '';
    this.assigneeId = props.assigneeId ?? null;
    this.labels = props.labels ?? [];
    this.version = props.version;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  /** Returns the same card with the number issued by its project and that project's key. */
  withKey(number: number, projectKey: string): Card {
    return new Card({ ...this.props(), number, projectKey });
  }

  /** The human-readable id, e.g. `OMNI-142`. */
  get key(): string {
    return `${this.projectKey}-${String(this.number)}`;
  }

  static create(
    input: NewCard,
    placement: CardPlacement,
  ): { card: Card; events: readonly [CardCreated] } {
    const { column } = placement;
    if (placement.cardsInBoard >= MAX_CARDS_PER_BOARD) {
      throw new LimitExceededError(`A board holds at most ${String(MAX_CARDS_PER_BOARD)} cards.`);
    }
    column.assertCanAcceptCard(placement.cardsInColumn);
    const card = new Card({
      id: input.id,
      boardId: column.boardId,
      columnId: column.id,
      title: normalizeName(input.title, CARD_TITLE_MAX_LENGTH, CARD_TITLE_SUBJECT),
      description: input.description,
      rank: input.rank,
      assigneeId: input.assigneeId,
      labels: normalizeLabels(input.labels),
      version: INITIAL_VERSION,
      createdAt: input.now,
      updatedAt: input.now,
    });
    return { card, events: [new CardCreated(card.boardId, card.id, card.columnId)] };
  }

  update(
    changes: CardChanges,
    expectedVersion: number,
    now: Date,
  ): { card: Card; events: readonly CardUpdated[] } {
    this.assertVersion(expectedVersion);
    const changedFields = Object.keys(changes).filter(
      (field) => changes[field as keyof CardChanges] !== undefined,
    );
    if (changedFields.length === 0) return { card: this, events: [] };
    const card = new Card({
      ...this.props(),
      title:
        changes.title === undefined
          ? this.title
          : normalizeName(changes.title, CARD_TITLE_MAX_LENGTH, CARD_TITLE_SUBJECT),
      description: changes.description ?? this.description,
      assigneeId: changes.assigneeId === undefined ? this.assigneeId : changes.assigneeId,
      labels: changes.labels === undefined ? this.labels : normalizeLabels(changes.labels),
      version: this.version + 1,
      updatedAt: now,
    });
    return { card, events: [new CardUpdated(this.boardId, this.id, changedFields)] };
  }

  /**
   * Puts the card at `rank` in `target.column`; the WIP limit applies only when the column changes.
   * `target.cardsInColumn` is the current count in the target column, including this card if the
   * column is unchanged.
   */
  move(
    target: { column: Column; cardsInColumn: number },
    rank: string,
    expectedVersion: number,
    now: Date,
  ): { card: Card; events: readonly [CardMoved] } {
    if (target.column.boardId !== this.boardId) {
      throw new NotFoundError('Target column does not belong to the card board.');
    }
    this.assertVersion(expectedVersion);
    if (target.column.id !== this.columnId) {
      target.column.assertCanAcceptCard(target.cardsInColumn);
    }
    const card = new Card({
      ...this.props(),
      columnId: target.column.id,
      rank,
      version: this.version + 1,
      updatedAt: now,
    });
    return {
      card,
      events: [new CardMoved(this.boardId, this.id, this.columnId, target.column.id)],
    };
  }

  delete(): { events: readonly [CardDeleted] } {
    return { events: [new CardDeleted(this.boardId, this.id, this.columnId)] };
  }

  private assertVersion(expectedVersion: number): void {
    if (expectedVersion !== this.version) {
      throw new VersionConflictError(
        `Card is at version ${String(this.version)}, expected ${String(expectedVersion)}.`,
      );
    }
  }

  private props(): CardProps {
    return {
      id: this.id,
      boardId: this.boardId,
      columnId: this.columnId,
      title: this.title,
      description: this.description,
      rank: this.rank,
      number: this.number,
      projectKey: this.projectKey,
      assigneeId: this.assigneeId,
      labels: this.labels,
      version: this.version,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }
}
