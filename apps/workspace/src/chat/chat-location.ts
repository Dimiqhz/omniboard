const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHAT_PATH = /^\/chat(?:\/([^/]+))?\/?$/;

export interface ChatRoute {
  /** The open channel; null if none is selected. */
  readonly channelId: string | null;
}

/** Parses `/chat` and `/chat/:channelId`; the id must be a UUID. */
export function parseChatRoute(pathname: string): ChatRoute | null {
  const match = CHAT_PATH.exec(pathname);
  if (match === null) return null;
  const channelId = match[1];
  if (channelId === undefined) return { channelId: null };
  return UUID.test(channelId) ? { channelId } : null;
}

export function chatPath(channelId?: string): string {
  return channelId === undefined ? '/chat' : `/chat/${channelId}`;
}
