import * as z from 'zod';

export const CI_PROVIDERS = ['github', 'gitlab'] as const;

export const ciProviderSchema = z.enum(CI_PROVIDERS);

export type CiProvider = z.infer<typeof ciProviderSchema>;

export const CI_REPOSITORY_MAX_SEGMENT_LENGTH = 100;
/** Maximum number of segments in a GitLab path such as `group/subgroup/…/project`. */
export const GITLAB_REPOSITORY_MAX_SEGMENTS = 6;

const SEGMENT_PATTERN = new RegExp(
  `^[A-Za-z0-9_.-]{1,${String(CI_REPOSITORY_MAX_SEGMENT_LENGTH)}}$`,
);
const SEGMENT_SEPARATOR = '/';
const PARENT_DIRECTORY_MARK = '..';
const CURRENT_DIRECTORY_SEGMENT = '.';
const GITHUB_SEGMENTS = 2;
const GITLAB_MIN_SEGMENTS = 2;

/**
 * Whether `repository` is an allowed provider path: `owner/name` for GitHub, 2–6 segments for
 * GitLab, each matching `[A-Za-z0-9_.-]{1,100}`, with `..` and a lone `.` segment refused. The
 * allow-list matters because the value becomes part of a URL path on a fixed host.
 */
export function isValidCiRepository(provider: CiProvider, repository: string): boolean {
  if (repository.includes(PARENT_DIRECTORY_MARK)) return false;
  const segments = repository.split(SEGMENT_SEPARATOR);
  const [minimum, maximum] =
    provider === 'github'
      ? [GITHUB_SEGMENTS, GITHUB_SEGMENTS]
      : [GITLAB_MIN_SEGMENTS, GITLAB_REPOSITORY_MAX_SEGMENTS];
  return (
    segments.length >= minimum &&
    segments.length <= maximum &&
    segments.every(
      (segment) => segment !== CURRENT_DIRECTORY_SEGMENT && SEGMENT_PATTERN.test(segment),
    )
  );
}
