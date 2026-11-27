import { InvalidWipLimitError } from '../errors/invalid-wip-limit.error.js';
import { ColumnNotEmptyError } from '../errors/column-not-empty.error.js';
import { LimitExceededError } from '../errors/limit-exceeded.error.js';
import { WipLimitExceededError } from '../errors/wip-limit-exceeded.error.js';
import { normalizeName } from '../name/normalize-name.js';
import { ColumnCreated } from './column-created.event.js';
import { ColumnDeleted } from './column-deleted.event.js';
import { ColumnUpdated } from './column-updated.event.js';

/**
 * Mirrors `COLUMN_NAME_MAX_LENGTH`, `WIP_LIMIT_MIN` and `WIP_LIMIT_MAX` in `packages/contracts`.
 */
export const COLUMN_NAME_MAX_LENGTH = 60;
export const WIP_LIMIT_MIN = 1;
export const WIP_LIMIT_MAX = 999;
export const MAX_COLUMNS_PER_BOARD = 50;
const COLUMN_NAME_SUBJECT = 'Column name';

export interface ColumnProps {
  readonly id: string;
  readonly boardId: string;
  readonly name: string;
  /** `null` means unlimited. */
  readonly wipLimit: number | null;
  readonly rank: string;
}

export interface NewColumn extends ColumnProps {
  /** Number of columns the board already holds. */
  readonly columnsInBoard: number;
}

export interface ColumnChanges {
  readonly name?: string;
  readonly wipLimit?: number | null;
  readonly rank?: string;
}

function assertWipLimit(wipLimit: number | null): void {
  if (wipLimit === null) return;
  if (!Number.isInteger(wipLimit) || wipLimit < WIP_LIMIT_MIN || wipLimit > WIP_LIMIT_MAX) {
    throw new InvalidWipLimitError(
      `WIP limit must be null or an integer from ${String(WIP_LIMIT_MIN)} to ${String(WIP_LIMIT_MAX)}.`,
    );
  }
}

/** Immutable: every change returns the next state together with the events it produced. */
export class Column {
  readonly id: string;
  readonly boardId: string;
  readonly name: string;
  readonly wipLimit: number | null;
  readonly rank: string;

  /** Rehydrates trusted stored state; create new columns with {@link Column.create}. */
  constructor(props: ColumnProps) {
    this.id = props.id;
    this.boardId = props.boardId;
    this.name = props.name;
    this.wipLimit = props.wipLimit;
    this.rank = props.rank;
  }

  static create(input: NewColumn): { column: Column; events: readonly [ColumnCreated] } {
    if (input.columnsInBoard >= MAX_COLUMNS_PER_BOARD) {
      throw new LimitExceededError(
        `A board holds at most ${String(MAX_COLUMNS_PER_BOARD)} columns.`,
      );
    }
    assertWipLimit(input.wipLimit);
    const name = normalizeName(input.name, COLUMN_NAME_MAX_LENGTH, COLUMN_NAME_SUBJECT);
    const column = new Column({
      id: input.id,
      boardId: input.boardId,
      name,
      wipLimit: input.wipLimit,
      rank: input.rank,
    });
    return { column, events: [new ColumnCreated(column.boardId, column.id)] };
  }

  /** Applies the given fields at once; a single event lists the field names, never the values. */
  update(changes: ColumnChanges): { column: Column; events: readonly ColumnUpdated[] } {
    const changedFields = Object.keys(changes).filter(
      (field) => changes[field as keyof ColumnChanges] !== undefined,
    );
    if (changedFields.length === 0) return { column: this, events: [] };
    if (changes.wipLimit !== undefined) assertWipLimit(changes.wipLimit);
    const column = new Column({
      ...this.props(),
      name:
        changes.name === undefined
          ? this.name
          : normalizeName(changes.name, COLUMN_NAME_MAX_LENGTH, COLUMN_NAME_SUBJECT),
      wipLimit: changes.wipLimit === undefined ? this.wipLimit : changes.wipLimit,
      rank: changes.rank ?? this.rank,
    });
    return { column, events: [new ColumnUpdated(this.boardId, this.id, changedFields)] };
  }

  /**
   * Refuses one more card when `cardsInColumn` has reached the limit. A limit may be lowered below
   * the current count; it only blocks intake.
   */
  assertCanAcceptCard(cardsInColumn: number): void {
    if (this.wipLimit !== null && cardsInColumn >= this.wipLimit) {
      throw new WipLimitExceededError(
        `Column holds ${String(cardsInColumn)} cards, WIP limit is ${String(this.wipLimit)}.`,
      );
    }
  }

  delete(cardsInColumn: number): { events: readonly [ColumnDeleted] } {
    if (cardsInColumn > 0) {
      throw new ColumnNotEmptyError('A column that still holds cards cannot be deleted.');
    }
    return { events: [new ColumnDeleted(this.boardId, this.id)] };
  }

  private props(): ColumnProps {
    return {
      id: this.id,
      boardId: this.boardId,
      name: this.name,
      wipLimit: this.wipLimit,
      rank: this.rank,
    };
  }
}
