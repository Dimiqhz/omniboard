import { findMentionQuery, insertMention, insertToken } from './mention-query';

describe('findMentionQuery', () => {
  it('находит набранное после «@» перед кареткой', () => {
    expect(findMentionQuery('привет @ан', 10)).toEqual({ start: 7, text: 'ан' });
    expect(findMentionQuery('@', 1)).toEqual({ start: 0, text: '' });
  });

  it('не срабатывает на почту и на «@» после слова', () => {
    expect(findMentionQuery('anna@example.com', 16)).toBeNull();
    expect(findMentionQuery('привет @ан рано', 15)).toBeNull();
  });

  it('смотрит только до каретки', () => {
    expect(findMentionQuery('@анна и дальше', 3)).toEqual({ start: 0, text: 'ан' });
  });
});

describe('вставка', () => {
  it('заменяет набранное на имя и ставит каретку после пробела', () => {
    const query = findMentionQuery('привет @ан', 10);
    if (query === null) throw new Error('упоминание не найдено');

    expect(insertMention('привет @ан', query, 10, 'Анна Соколова')).toEqual({
      value: 'привет @Анна Соколова ',
      caret: 22,
    });
  });

  it('вставляет ключ карточки через пробел от предыдущего слова', () => {
    expect(insertToken('глянь', 5, 'OMNI-142')).toEqual({ value: 'глянь OMNI-142 ', caret: 15 });
    expect(insertToken('', 0, 'OMNI-142')).toEqual({ value: 'OMNI-142 ', caret: 9 });
    expect(insertToken('глянь ', 6, 'OMNI-142').value).toBe('глянь OMNI-142 ');
  });
});
