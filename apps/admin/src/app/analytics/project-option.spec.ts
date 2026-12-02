import { InvalidProjectListError, parseProjectOptions } from './project-option';

const ORGANIZATION = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';
const OTHER_ORGANIZATION = '6b2f1d4e-0c8a-4d3b-9e52-4a7f8b0c1d23';

const project = (id: string, organizationId: string) => ({
  id,
  organizationId,
  key: 'OMNI',
  name: `Проект ${id}`,
  boards: [{ id: 'board', name: 'Доска' }],
});

describe('parseProjectOptions', () => {
  it('оставляет проекты текущей организации и только нужные поля', () => {
    const body = { items: [project('p1', ORGANIZATION), project('p2', OTHER_ORGANIZATION)] };

    expect(parseProjectOptions(body, ORGANIZATION)).toEqual([
      { id: 'p1', key: 'OMNI', name: 'Проект p1' },
    ]);
  });

  it('пустой список проектов — пустой результат', () => {
    expect(parseProjectOptions({ items: [] }, ORGANIZATION)).toEqual([]);
  });

  it.each([
    ['не объект', 'text'],
    ['нет items', {}],
    ['items не массив', { items: 'x' }],
    ['у проекта нет имени', { items: [{ id: 'p', organizationId: ORGANIZATION, key: 'K' }] }],
    ['элемент не объект', { items: [null] }],
  ])('ответ не по форме (%s) — типизированная ошибка', (_name, body) => {
    expect(() => parseProjectOptions(body, ORGANIZATION)).toThrow(InvalidProjectListError);
  });
});
