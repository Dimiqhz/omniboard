import { describe, expect, it } from 'vitest';

import { putCiConnectionRequestSchema } from './ci-connection.js';
import { CI_REPOSITORY_MAX_SEGMENT_LENGTH, isValidCiRepository } from './ci-repository.js';
import {
  PIPELINE_COMMIT_MESSAGE_MAX_LENGTH,
  PIPELINE_RUNS_MAX_COUNT,
  pipelineRunSchema,
} from './pipeline-run.js';
import { pipelinesResponseSchema } from './pipelines-response.js';

const run = {
  id: '1234',
  status: 'success',
  durationSeconds: 95,
  branch: 'feature/OMNI-142-login',
  commitSha: '3f2a9c1d',
  commitMessage: 'OMNI-142: add login',
  webUrl: 'https://github.com/acme/app/actions/runs/1234',
  startedAt: '2026-12-01T10:00:00.000Z',
  cardKeys: ['OMNI-142'],
  cards: [{ id: '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594', title: 'Вход' }],
};

describe('isValidCiRepository', () => {
  it.each(['acme/app', 'A_b.c-d/e.f_g-h', 'a/b'])('accepts the GitHub path %s', (repository) => {
    expect(isValidCiRepository('github', repository)).toBe(true);
  });

  it.each([
    '',
    'acme',
    'acme/app/extra',
    'acme//app',
    '/app',
    'acme/',
    'acme/app/',
    'acme/..',
    'acme/.',
    './app',
    '../app',
    'acme/a..b',
    'acme/app?x=1',
    'acme/app#frag',
    'acme/app\n',
    'acme/ap p',
    'acme\\app',
    'https://evil.example/x/y',
    'acme/app%2e%2e',
    'acme/приложение',
    `${'a'.repeat(CI_REPOSITORY_MAX_SEGMENT_LENGTH + 1)}/app`,
    `acme/${'a'.repeat(CI_REPOSITORY_MAX_SEGMENT_LENGTH + 1)}`,
  ])('rejects the GitHub path %j', (repository) => {
    expect(isValidCiRepository('github', repository)).toBe(false);
  });

  it('accepts a segment of exactly the maximum length', () => {
    const segment = 'a'.repeat(CI_REPOSITORY_MAX_SEGMENT_LENGTH);
    expect(isValidCiRepository('github', `${segment}/${segment}`)).toBe(true);
  });

  it('accepts a GitLab path of two to six segments and no more', () => {
    for (const count of [2, 3, 4, 5, 6]) {
      const path = Array.from({ length: count }, (_, index) => `g${String(index)}`).join('/');
      expect(isValidCiRepository('gitlab', path)).toBe(true);
    }
    expect(isValidCiRepository('gitlab', 'g')).toBe(false);
    expect(isValidCiRepository('gitlab', 'a/b/c/d/e/f/g')).toBe(false);
  });

  it('applies the same alphabet and the ".." rule to GitLab', () => {
    expect(isValidCiRepository('gitlab', 'group/sub/..')).toBe(false);
    expect(isValidCiRepository('gitlab', 'group/sub project')).toBe(false);
    expect(isValidCiRepository('gitlab', 'group/sub/app?x')).toBe(false);
  });
});

describe('putCiConnectionRequestSchema', () => {
  it('accepts a provider with a matching repository', () => {
    const body = { provider: 'gitlab', repository: 'acme/platform/api' };
    expect(putCiConnectionRequestSchema.parse(body)).toEqual(body);
  });

  it('rejects a GitHub provider with a three-segment path', () => {
    const result = putCiConnectionRequestSchema.safeParse({
      provider: 'github',
      repository: 'acme/platform/api',
    });
    expect(result.success).toBe(false);
  });

  it('rejects an unknown provider, extra keys and a missing repository', () => {
    expect(
      putCiConnectionRequestSchema.safeParse({ provider: 'bitbucket', repository: 'a/b' }).success,
    ).toBe(false);
    expect(
      putCiConnectionRequestSchema.safeParse({ provider: 'github', repository: 'a/b', token: 'x' })
        .success,
    ).toBe(false);
    expect(putCiConnectionRequestSchema.safeParse({ provider: 'github' }).success).toBe(false);
  });
});

describe('pipelineRunSchema', () => {
  it('accepts a run with cards and a run that has not finished', () => {
    expect(pipelineRunSchema.parse(run)).toEqual(run);
    const running = { ...run, status: 'running', durationSeconds: null, webUrl: null };
    expect(pipelineRunSchema.safeParse(running).success).toBe(true);
  });

  it('rejects a status outside the shared enum', () => {
    expect(pipelineRunSchema.safeParse({ ...run, status: 'in_progress' }).success).toBe(false);
  });

  it('rejects a commit message over the cap and accepts one at the cap', () => {
    const atCap = 'я'.repeat(PIPELINE_COMMIT_MESSAGE_MAX_LENGTH);
    expect(pipelineRunSchema.safeParse({ ...run, commitMessage: atCap }).success).toBe(true);
    expect(pipelineRunSchema.safeParse({ ...run, commitMessage: `${atCap}я` }).success).toBe(false);
  });

  it('rejects a negative duration and extra keys', () => {
    expect(pipelineRunSchema.safeParse({ ...run, durationSeconds: -1 }).success).toBe(false);
    expect(pipelineRunSchema.safeParse({ ...run, token: 'x' }).success).toBe(false);
  });
});

describe('pipelinesResponseSchema', () => {
  const response = { runs: [run], source: 'demo', fetchedAt: '2026-12-01T10:05:00.000Z' };

  it('accepts the demo source and rejects an unknown one', () => {
    expect(pipelinesResponseSchema.parse(response)).toEqual(response);
    expect(pipelinesResponseSchema.safeParse({ ...response, source: 'jenkins' }).success).toBe(
      false,
    );
  });

  it('accepts at most the maximum number of runs', () => {
    const runs = Array.from({ length: PIPELINE_RUNS_MAX_COUNT }, () => run);
    expect(pipelinesResponseSchema.safeParse({ ...response, runs }).success).toBe(true);
    expect(pipelinesResponseSchema.safeParse({ ...response, runs: [...runs, run] }).success).toBe(
      false,
    );
  });
});
