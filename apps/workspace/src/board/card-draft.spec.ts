import { COLUMN_BACKLOG, makeCard, MEMBER_ANNA, MEMBER_MAXIM } from '../test/board-fixtures';
import { buildUpdateRequest, checkNewLabel, draftOf, validateDraft } from './card-draft';

const card = makeCard(1, COLUMN_BACKLOG, {
  title: 'Экспорт отчёта',
  description: 'Нужен CSV',
  assigneeId: MEMBER_ANNA,
  labels: ['api', 'metrics'],
  version: 4,
});

describe('buildUpdateRequest', () => {
  it('без изменений запроса нет', () => {
    expect(buildUpdateRequest(card, draftOf(card))).toBeNull();
  });

  it('название сравнивается после обрезки пробелов, как на сервере', () => {
    expect(buildUpdateRequest(card, { ...draftOf(card), title: '  Экспорт отчёта ' })).toBeNull();
  });

  it('содержит только изменённые поля и версию, на которую опирались правки', () => {
    const request = buildUpdateRequest(card, {
      ...draftOf(card),
      title: ' Новое ',
      assigneeId: MEMBER_MAXIM,
    });

    expect(request).toEqual({ title: 'Новое', assigneeId: MEMBER_MAXIM, expectedVersion: 4 });
  });

  it('снятие исполнителя и меток — явные null и пустой список', () => {
    const request = buildUpdateRequest(card, { ...draftOf(card), assigneeId: null, labels: [] });

    expect(request).toEqual({ assigneeId: null, labels: [], expectedVersion: 4 });
  });

  it('другой порядок меток — изменение', () => {
    const request = buildUpdateRequest(card, { ...draftOf(card), labels: ['metrics', 'api'] });

    expect(request).toMatchObject({ labels: ['metrics', 'api'] });
  });
});

describe('validateDraft', () => {
  it('принимает исходные значения', () => {
    expect(validateDraft(draftOf(card))).toEqual({});
  });

  it.each(['', '   ', 'я'.repeat(201)])('отклоняет название «%s»', (title) => {
    expect(validateDraft({ ...draftOf(card), title })).toHaveProperty('title');
  });

  it('отклоняет слишком длинное описание', () => {
    expect(validateDraft({ ...draftOf(card), description: 'я'.repeat(10_001) })).toHaveProperty(
      'description',
    );
  });
});

describe('checkNewLabel', () => {
  it('принимает новую метку, обрезая пробелы', () => {
    expect(checkNewLabel(['api'], ' ui ')).toEqual({ label: 'ui' });
  });

  it.each([
    [['api'], 'api', 'Такая метка уже есть.'],
    [[], '', 'Метка: от 1 до 32 символов.'],
    [[], 'я'.repeat(33), 'Метка: от 1 до 32 символов.'],
    [Array.from({ length: 10 }, (_, i) => `m${String(i)}`), 'ещё', 'Меток не больше 10.'],
  ])('отклоняет %j + «%s»', (existing, input, reason) => {
    expect(checkNewLabel(existing, input)).toEqual({ reason });
  });
});
