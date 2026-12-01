import { render, screen } from '@testing-library/react';
import { PresenceStack } from './presence-stack';

const USERS = [
  'Алина Рубцова',
  'Максим Одинцов',
  'Тимур Хасанов',
  'Дарья Лаврова',
  'Иван Петров',
  'Ольга Ким',
].map((name, index) => ({ id: `user-${String(index)}`, name }));

describe('PresenceStack', () => {
  it('показывает группу с доступным именем и аватары', () => {
    render(<PresenceStack users={USERS.slice(0, 2)} label="Сейчас на доске: 2 человека" />);

    const group = screen.getByRole('group', { name: 'Сейчас на доске: 2 человека' });
    expect(group).toHaveTextContent('АР');
    expect(group).toHaveTextContent('МО');
    expect(screen.queryByText(/^\+/)).not.toBeInTheDocument();
  });

  it('сворачивает лишних в «+N»', () => {
    render(<PresenceStack users={USERS} label="Сейчас на доске: 6 человек" />);

    expect(screen.getByText('+2')).toBeInTheDocument();
    expect(screen.queryByTitle('Иван Петров')).not.toBeInTheDocument();
  });

  it('уважает maxVisible', () => {
    render(<PresenceStack users={USERS} label="Онлайн" maxVisible={1} />);

    expect(screen.getByText('+5')).toBeInTheDocument();
  });

  it('пустой список — пустая группа без счётчика', () => {
    render(<PresenceStack users={[]} label="Никого нет" />);

    expect(screen.getByRole('group', { name: 'Никого нет' })).toBeEmptyDOMElement();
  });
});
