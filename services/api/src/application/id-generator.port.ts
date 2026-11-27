/** Source of identifiers for new entities; replaceable to get predictable ids in tests. */
export interface IdGenerator {
  /** Returns a new UUID. */
  next(): string;
}

export const ID_GENERATOR = Symbol('ID_GENERATOR');
