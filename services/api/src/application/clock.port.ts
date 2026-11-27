/** Source of the current time; replaceable to get predictable timestamps in tests. */
export interface Clock {
  now(): Date;
}

export const CLOCK = Symbol('CLOCK');
