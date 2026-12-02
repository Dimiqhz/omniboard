import { FormControl } from '@angular/forms';
import { projectKeyValidator } from './project-key.validator';

function check(value: string) {
  return projectKeyValidator(new FormControl(value, { nonNullable: true }));
}

describe('projectKeyValidator', () => {
  it.each(['OM', 'OMNI', 'ABCDEFGHIJ'])('принимает ключ %s', (key) => {
    expect(check(key)).toBeNull();
  });

  it('пропускает пустое значение: его проверяет required', () => {
    expect(check('')).toBeNull();
  });

  it.each(['A', 'ABCDEFGHIJK', 'omni', 'Omni', 'OM1', 'ОМНИ', 'OM-NI', ' OMNI', 'OMNI '])(
    'отклоняет ключ «%s»',
    (key) => {
      expect(check(key)).toEqual({ projectKey: true });
    },
  );
});
