export type MessageToken =
  | { readonly kind: 'mention'; readonly text: string; readonly userId: string }
  | { readonly kind: 'card'; readonly text: string; readonly cardId: string };

export type MessageSegment = { readonly kind: 'text'; readonly text: string } | MessageToken;

const WORD_CHARACTER = /[\p{L}\p{N}_]/u;
const KEY_CHARACTER = /[\p{L}\p{N}_-]/u;

function isBoundary(body: string, index: number, pattern: RegExp): boolean {
  const character = body[index];
  return character === undefined || !pattern.test(character);
}

function isStandalone(body: string, token: MessageToken, start: number): boolean {
  const end = start + token.text.length;
  if (token.kind === 'mention') return isBoundary(body, end, WORD_CHARACTER);
  return isBoundary(body, start - 1, KEY_CHARACTER) && isBoundary(body, end, KEY_CHARACTER);
}

function findToken(
  body: string,
  tokens: readonly MessageToken[],
  from: number,
): { readonly token: MessageToken; readonly start: number } | null {
  let best: { readonly token: MessageToken; readonly start: number } | null = null;
  for (const token of tokens) {
    let start = body.indexOf(token.text, from);
    while (start !== -1 && !isStandalone(body, token, start)) {
      start = body.indexOf(token.text, start + 1);
    }
    if (start === -1) continue;
    const isEarlier = best === null || start < best.start;
    const isLongerAtSamePlace =
      best !== null && start === best.start && token.text.length > best.token.text.length;
    if (isEarlier || isLongerAtSamePlace) best = { token, start };
  }
  return best;
}

/**
 * Splits message text into plain parts and known tokens (`@Name`, card keys such as `OMNI-142`)
 * based on the message's mention and card ids. Everything else stays plain text; markup in the body
 * is not parsed.
 */
export function splitMessageBody(body: string, tokens: readonly MessageToken[]): MessageSegment[] {
  const segments: MessageSegment[] = [];
  let cursor = 0;
  for (;;) {
    const found = findToken(body, tokens, cursor);
    if (found === null) break;
    if (found.start > cursor)
      segments.push({ kind: 'text', text: body.slice(cursor, found.start) });
    segments.push(found.token);
    cursor = found.start + found.token.text.length;
  }
  if (cursor < body.length) segments.push({ kind: 'text', text: body.slice(cursor) });
  return segments;
}
