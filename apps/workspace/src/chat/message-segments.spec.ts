import { splitMessageBody, type MessageToken } from './message-segments';

const ANNA: MessageToken = { kind: 'mention', text: '@Анна', userId: 'anna' };
const ANNA_FULL: MessageToken = { kind: 'mention', text: '@Анна Соколова', userId: 'anna-s' };
const CARD_12: MessageToken = { kind: 'card', text: 'OMNI-12', cardId: 'c12' };
const CARD_1: MessageToken = { kind: 'card', text: 'OMNI-1', cardId: 'c1' };

describe('splitMessageBody', () => {
  it('без токенов отдаёт весь текст одним куском', () => {
    expect(splitMessageBody('Привет, <b>мир</b>', [])).toEqual([
      { kind: 'text', text: 'Привет, <b>мир</b>' },
    ]);
  });

  it('пустой текст не даёт кусков', () => {
    expect(splitMessageBody('', [ANNA])).toEqual([]);
  });

  it('режет текст на куски вокруг упоминания и ключа карточки', () => {
    expect(splitMessageBody('@Анна, глянь OMNI-12 до обеда', [ANNA, CARD_12])).toEqual([
      ANNA,
      { kind: 'text', text: ', глянь ' },
      CARD_12,
      { kind: 'text', text: ' до обеда' },
    ]);
  });

  it('при общем начале берёт самое длинное имя', () => {
    expect(splitMessageBody('@Анна Соколова, привет', [ANNA, ANNA_FULL])[0]).toEqual(ANNA_FULL);
  });

  it('не находит короткий ключ внутри длинного', () => {
    expect(splitMessageBody('см. OMNI-12', [CARD_1])).toEqual([
      { kind: 'text', text: 'см. OMNI-12' },
    ]);
  });

  it('не находит имя внутри более длинного слова', () => {
    expect(splitMessageBody('@Аннабель, привет', [ANNA])).toEqual([
      { kind: 'text', text: '@Аннабель, привет' },
    ]);
  });

  it('находит каждое вхождение токена', () => {
    const segments = splitMessageBody('OMNI-12 и ещё раз OMNI-12', [CARD_12]);
    expect(segments.filter((segment) => segment.kind === 'card')).toHaveLength(2);
  });

  it('не склеивает соседние токены и сохраняет текст целиком', () => {
    const body = '@Анна OMNI-12';
    const segments = splitMessageBody(body, [ANNA, CARD_12]);
    expect(segments.map((segment) => segment.text).join('')).toBe(body);
  });
});
