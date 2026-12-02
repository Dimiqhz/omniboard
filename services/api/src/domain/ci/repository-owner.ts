/**
 * Returns the account or top-level group of a repository path in lower case, as providers compare
 * names case-insensitively.
 */
export function repositoryOwner(repository: string): string {
  const [owner = ''] = repository.split('/');
  return owner.toLowerCase();
}

/** Whether the owner of `repository` is in `allowedOwners`, which must be lower-case. */
export function isRepositoryOwnerAllowed(
  repository: string,
  allowedOwners: readonly string[],
): boolean {
  return allowedOwners.includes(repositoryOwner(repository));
}
