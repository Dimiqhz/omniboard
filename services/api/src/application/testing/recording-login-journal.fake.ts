import type { LoginJournal, LoginJournalEntry } from '../auth/login-journal.port.js';

export class RecordingLoginJournal implements LoginJournal {
  readonly entries: LoginJournalEntry[] = [];

  record(entry: LoginJournalEntry): Promise<void> {
    this.entries.push(entry);
    return Promise.resolve();
  }
}
