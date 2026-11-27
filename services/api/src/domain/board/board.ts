import { normalizeName } from '../name/normalize-name.js';
import { BoardCreated } from './board-created.event.js';
import { BoardDeleted } from './board-deleted.event.js';
import { BoardRenamed } from './board-renamed.event.js';

/**
 * Mirrors `BOARD_NAME_MAX_LENGTH` in `packages/contracts` (the domain must not import contracts).
 */
export const BOARD_NAME_MAX_LENGTH = 120;
const BOARD_NAME_SUBJECT = 'Board name';

export interface BoardProps {
  readonly id: string;
  readonly projectId: string;
  readonly name: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface NewBoard {
  readonly id: string;
  readonly projectId: string;
  readonly name: string;
  readonly now: Date;
}

/** Immutable: every change returns the next state together with the events it produced. */
export class Board {
  readonly id: string;
  readonly projectId: string;
  readonly name: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;

  /** Rehydrates trusted stored state; create new boards with {@link Board.create}. */
  constructor(props: BoardProps) {
    this.id = props.id;
    this.projectId = props.projectId;
    this.name = props.name;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  static create(input: NewBoard): { board: Board; events: readonly [BoardCreated] } {
    const name = normalizeName(input.name, BOARD_NAME_MAX_LENGTH, BOARD_NAME_SUBJECT);
    const board = new Board({
      id: input.id,
      projectId: input.projectId,
      name,
      createdAt: input.now,
      updatedAt: input.now,
    });
    return { board, events: [new BoardCreated(board.id, board.projectId, board.name)] };
  }

  rename(rawName: string, now: Date): { board: Board; events: readonly [BoardRenamed] } {
    const name = normalizeName(rawName, BOARD_NAME_MAX_LENGTH, BOARD_NAME_SUBJECT);
    const board = new Board({ ...this.props(), name, updatedAt: now });
    return { board, events: [new BoardRenamed(this.id, name)] };
  }

  delete(): { events: readonly [BoardDeleted] } {
    return { events: [new BoardDeleted(this.id)] };
  }

  private props(): BoardProps {
    return {
      id: this.id,
      projectId: this.projectId,
      name: this.name,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }
}
