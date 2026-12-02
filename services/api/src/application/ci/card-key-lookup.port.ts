export interface NumberedCard {
  readonly id: string;
  readonly number: number;
  readonly title: string;
}

export interface CardKeyLookup {
  /** Cards of the project with these numbers; numbers with no card are omitted. */
  findByNumbers(projectId: string, numbers: readonly number[]): Promise<readonly NumberedCard[]>;
}

export const CARD_KEY_LOOKUP = Symbol('CARD_KEY_LOOKUP');
