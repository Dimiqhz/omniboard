import { CHAT_MESSAGE_CARD_IDS_MAX, CHAT_MESSAGE_MENTIONS_MAX } from '@omniboard/contracts';
import { buildDraft } from './message-draft';

describe('buildDraft', () => {
  it('отдаёт null для пустого и пробельного текста', () => {
    expect(buildDraft('', new Map(), new Map())).toBeNull();
    expect(buildDraft(' \n\t ', new Map(), new Map())).toBeNull();
  });

  it('обрезает пробелы по краям и оставляет внутренние переводы строк', () => {
    expect(buildDraft('  раз\nдва  ', new Map(), new Map())).toEqual({
      body: 'раз\nдва',
      mentions: [],
      cardIds: [],
    });
  });

  it('берёт только тех и те карточки, что остались в тексте', () => {
    const mentions = new Map([
      ['anna', 'Анна Соколова'],
      ['maxim', 'Максим Одинцов'],
    ]);
    const cards = new Map([
      ['c1', 'OMNI-1'],
      ['c2', 'OMNI-2'],
    ]);

    expect(buildDraft('@Анна Соколова, глянь OMNI-2', mentions, cards)).toEqual({
      body: '@Анна Соколова, глянь OMNI-2',
      mentions: ['anna'],
      cardIds: ['c2'],
    });
  });

  it('не превышает лимиты контракта', () => {
    const mentions = new Map(
      Array.from(
        { length: CHAT_MESSAGE_MENTIONS_MAX + 5 },
        (_unused, index) => [`u${String(index)}`, `Имя${String(index)}`] as const,
      ),
    );
    const cards = new Map(
      Array.from(
        { length: CHAT_MESSAGE_CARD_IDS_MAX + 5 },
        (_unused, index) => [`c${String(index)}`, `K-${String(index)}`] as const,
      ),
    );
    const body = [...[...mentions.values()].map((name) => `@${name}`), ...cards.values()].join(' ');

    const draft = buildDraft(body, mentions, cards);

    expect(draft?.mentions).toHaveLength(CHAT_MESSAGE_MENTIONS_MAX);
    expect(draft?.cardIds).toHaveLength(CHAT_MESSAGE_CARD_IDS_MAX);
  });
});
