import { DomainError } from './domain-error.js';

/** The project already has a channel with this name. */
export class ChannelNameTakenError extends DomainError {
  readonly code = 'CHANNEL_NAME_TAKEN';
}
