import { render, screen } from '@testing-library/react';
import { Avatar, initialsOf } from './avatar';

describe('initialsOf', () => {
  it.each([
    ['Анна Соколова', 'АС'],
    ['  максим   одинцов  ', 'МО'],
    ['Тимур', 'Т'],
    ['Анна Мария Соколова', 'АМ'],
    ['', '?'],
    ['   ', '?'],
  ])('для %j возвращает %j', (name, expected) => {
    expect(initialsOf(name)).toBe(expected);
  });

  it('не режет суррогатную пару пополам', () => {
    expect(initialsOf('𝒜lex')).toBe('𝒜');
  });
});

describe('Avatar', () => {
  it('читается как изображение с именем, если рядом нет имени', () => {
    render(<Avatar name="Анна Соколова" />);

    expect(screen.getByRole('img', { name: 'Анна Соколова' })).toHaveTextContent('АС');
  });

  it('скрывается от диктора, когда декоративный', () => {
    render(<Avatar name="Анна Соколова" decorative />);

    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByTitle('Анна Соколова')).toHaveAttribute('aria-hidden', 'true');
  });
});
