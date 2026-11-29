export const LOGIN_USER_AGENT_MAX_LENGTH = 256;

export type LoginOutcome = 'success' | 'invalid_credentials' | 'rate_limited';

/** One login attempt; never carries the presented email or password. */
export interface LoginJournalEntry {
  /** The account the attempt named, or `null` for an unknown email. */
  readonly userId: string | null;
  readonly outcome: LoginOutcome;
  readonly ip: string;
  /** At most `LOGIN_USER_AGENT_MAX_LENGTH` characters. */
  readonly userAgent: string;
  readonly occurredAt: Date;
}

export interface LoginJournal {
  record(entry: LoginJournalEntry): Promise<void>;
}

export const LOGIN_JOURNAL = Symbol('LOGIN_JOURNAL');
