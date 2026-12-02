/**
 * Builds an invitation link. The token is in the URL fragment, so it is not sent to the server and
 * does not reach access logs or the `Referer` header.
 */
export function buildInvitationLink(workspaceOrigin: string, token: string): string {
  return `${workspaceOrigin}/invitations/accept#token=${encodeURIComponent(token)}`;
}
