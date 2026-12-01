import { render, screen } from '@testing-library/react';
import { uuid } from '../test/board-fixtures';
import type { CardRef } from './card-ref';
import { MessageBody, type MessageBodyProps } from './message-body';

const SELF = uuid(1);
const ANNA = uuid(2);
const BOARD = uuid(3);
const CARD = uuid(4);
const CARD_REF: CardRef = {
  id: CARD,
  boardId: BOARD,
  key: 'OMNI-142',
  title: 'Перенос карточки',
};

function renderBody(overrides: Partial<MessageBodyProps>) {
  const props: MessageBodyProps = {
    body: '',
    mentions: [],
    cardIds: [],
    names: new Map([
      [SELF, 'Алина Рубцова'],
      [ANNA, 'Анна Соколова'],
    ]),
    cards: new Map([[CARD, CARD_REF]]),
    selfUserId: SELF,
    ...overrides,
  };
  return render(<MessageBody {...props} />);
}

describe('тело сообщения', () => {
  it('ведёт ссылку на карточку на /boards/:id/cards/:cardId из id сервера', () => {
    renderBody({ body: 'Глянь OMNI-142 до обеда', cardIds: [CARD] });

    const link = screen.getByRole('link', { name: 'OMNI-142' });
    expect(link).toHaveAttribute('href', `/boards/${BOARD}/cards/${CARD}`);
    expect(link).toHaveAttribute('title', 'Перенос карточки');
  });

  it('выделяет упоминание, а упоминание себя — отдельным видом', () => {
    const { container } = renderBody({
      body: '@Анна Соколова и @Алина Рубцова, привет',
      mentions: [ANNA, SELF],
    });

    const marks = container.querySelectorAll('.ob-message-body__mention');
    expect(marks).toHaveLength(2);
    expect(marks[0]).not.toHaveClass('ob-message-body__mention--self');
    expect(marks[1]).toHaveClass('ob-message-body__mention--self');
  });

  it('показывает разметку из текста буквами и не создаёт элементов', () => {
    const body =
      '<img src=x onerror="alert(1)"><script>alert(2)</script> <a href="javascript:alert(3)">x</a>';
    const { container } = renderBody({ body });

    expect(container.querySelector('img, script, a')).toBeNull();
    expect(container).toHaveTextContent(body);
  });

  it('не делает ссылкой адрес, написанный в тексте', () => {
    renderBody({ body: 'Смотри https://example.com/boards/x и javascript:alert(1)' });

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('не превращает в ссылку ключ, которого нет в списке cardIds сообщения', () => {
    renderBody({ body: 'Похоже на OMNI-142', cardIds: [] });

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('оставляет ключ текстом, если карточка не загружена и адрес неизвестен', () => {
    renderBody({ body: 'Глянь OMNI-142', cardIds: [CARD], cards: new Map() });

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('Глянь OMNI-142')).toBeInTheDocument();
  });

  it('сохраняет переводы строк текста', () => {
    const { container } = renderBody({ body: 'первая\nвторая' });

    expect(container.querySelector('.ob-message-body')?.textContent).toBe('первая\nвторая');
  });
});
