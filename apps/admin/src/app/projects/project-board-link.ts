/** URL of a board in the workspace, using its `/boards/:id` route. */
export function buildBoardLink(workspaceOrigin: string, boardId: string): string {
  return `${workspaceOrigin}/boards/${encodeURIComponent(boardId)}`;
}
