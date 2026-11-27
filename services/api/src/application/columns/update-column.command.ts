import type { ICommand } from '@nestjs/cqrs';
import type { ColumnPlacement } from './column-position.js';

export interface ColumnChangeSet extends ColumnPlacement {
  readonly name?: string;
  /** `null` clears the limit; `undefined` leaves it unchanged. */
  readonly wipLimit?: number | null;
}

export class UpdateColumnCommand implements ICommand {
  constructor(
    readonly boardId: string,
    readonly columnId: string,
    readonly changes: ColumnChangeSet,
  ) {}
}
