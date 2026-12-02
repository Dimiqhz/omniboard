/** Most rooms one connection may be in; a join beyond that is answered with `rate_limited`. */
export const MAX_ROOMS_PER_SOCKET = 20;

/**
 * At most one `cursor.moved` per connection in this window (milliseconds); the latest position is
 * sent last.
 */
export const CURSOR_THROTTLE_MS = 50;

/** Longest accepted handshake token; longer ones are refused before parsing. */
export const MAX_HANDSHAKE_TOKEN_LENGTH = 2048;

/**
 * How often, in milliseconds, the server rechecks that a connection's user can still read each of
 * its rooms. Bounds how long a removed member keeps receiving events.
 */
export const DEFAULT_SUBSCRIPTION_RECHECK_INTERVAL_MS = 15_000;

/** Injection token of the subscription recheck interval. */
export const SUBSCRIPTION_RECHECK_INTERVAL_MS = Symbol('SUBSCRIPTION_RECHECK_INTERVAL_MS');

/**
 * A cursor intent skips the membership lookup if the room was verified within this many
 * milliseconds.
 */
export const CURSOR_MEMBERSHIP_FRESH_MS = 1000;

/**
 * Minimum interval in milliseconds between relayed `chat.typing` events of a person in one channel;
 * others are acknowledged and dropped.
 */
export const CHAT_TYPING_THROTTLE_MS = 2000;

/** Maximum `canvas.operation` intents per connection per window; the rest get `rate_limited`. */
export const CANVAS_OPERATIONS_PER_WINDOW = 20;
export const CANVAS_OPERATION_WINDOW_MS = 1000;
