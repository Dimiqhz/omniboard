import { FormControl } from '@angular/forms';
import {
  CI_REPOSITORY_MAX_SEGMENT_LENGTH,
  isValidCiRepository,
  type CiProvider,
} from '@omniboard/contracts';
import { CI_REPOSITORY_ERROR, ciRepositoryValidator } from './ci-repository.validator';

function errorsOf(provider: CiProvider, value: string | null): unknown {
  return ciRepositoryValidator(() => provider)(new FormControl(value));
}

describe('ciRepositoryValidator', () => {
  it.each(['acme/app', 'A_b.c-d/e.f_g-h'])('принимает GitHub-путь %s', (repository) => {
    expect(errorsOf('github', repository)).toBeNull();
  });

  it.each([
    'acme',
    'acme/app/extra',
    'acme//app',
    'acme/..',
    'acme/.',
    'acme/app?x=1',
    'acme/ap p',
    'https://evil.example/x/y',
    'acme/приложение',
    `acme/${'a'.repeat(CI_REPOSITORY_MAX_SEGMENT_LENGTH + 1)}`,
  ])('отклоняет GitHub-путь %j', (repository) => {
    expect(errorsOf('github', repository)).toEqual({ [CI_REPOSITORY_ERROR]: true });
  });

  it('GitLab допускает вложенные группы, GitHub — нет', () => {
    expect(errorsOf('gitlab', 'acme/platform/api')).toBeNull();
    expect(errorsOf('github', 'acme/platform/api')).toEqual({ [CI_REPOSITORY_ERROR]: true });
    expect(errorsOf('gitlab', 'a/b/c/d/e/f/g')).toEqual({ [CI_REPOSITORY_ERROR]: true });
  });

  it('пустое значение — не ошибка формата: о нём говорит required', () => {
    expect(errorsOf('github', '')).toBeNull();
    expect(errorsOf('github', null)).toBeNull();
  });

  it('даёт тот же ответ, что и правило из contracts, на каждом провайдере', () => {
    const samples = ['acme/app', 'acme/platform/api', 'acme', 'a/../b', 'a/b/c/d/e/f', 'a b/c'];
    for (const provider of ['github', 'gitlab'] as const) {
      for (const sample of samples) {
        expect(errorsOf(provider, sample) === null).toBe(isValidCiRepository(provider, sample));
      }
    }
  });

  it('читает провайдера при каждой проверке', () => {
    let provider: CiProvider = 'gitlab';
    const control = new FormControl('acme/platform/api');
    const validator = ciRepositoryValidator(() => provider);

    expect(validator(control)).toBeNull();
    provider = 'github';
    expect(validator(control)).toEqual({ [CI_REPOSITORY_ERROR]: true });
  });
});
