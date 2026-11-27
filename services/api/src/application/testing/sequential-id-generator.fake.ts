import type { IdGenerator } from '../id-generator.port.js';

const ID_PREFIX = '00000000-0000-4000-8000-';
const ID_COUNTER_DIGITS = 12;

/** Returns UUID-shaped ids in order: …000000000001, …000000000002, and so on. */
export class SequentialIdGenerator implements IdGenerator {
  private counter = 0;

  next(): string {
    this.counter += 1;
    return SequentialIdGenerator.idAt(this.counter);
  }

  /** The id returned on the `position`-th call, counting from 1. */
  static idAt(position: number): string {
    return ID_PREFIX + String(position).padStart(ID_COUNTER_DIGITS, '0');
  }
}
