import { fireEvent, render, screen } from '@testing-library/react';
import { Menu, type MenuItem } from './menu';

function renderMenu(items: readonly MenuItem[]) {
  render(<Menu label="Портал" items={items} />);
  return screen.getByRole('button', { name: 'Портал' });
}

const ITEMS: MenuItem[] = [
  { id: 'one', label: 'Первый' },
  { id: 'two', label: 'Второй' },
  { id: 'three', label: 'Третий' },
];

describe('Menu', () => {
  it('закрыто по умолчанию и сообщает о всплывающем меню', () => {
    const trigger = renderMenu(ITEMS);

    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('открывается кликом и переводит фокус на первый пункт', () => {
    const trigger = renderMenu(ITEMS);

    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menu', { name: 'Портал' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Первый' })).toHaveFocus();
  });

  it('открывается стрелкой вниз на первый пункт и стрелкой вверх на последний', () => {
    const trigger = renderMenu(ITEMS);

    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(screen.getByRole('menuitem', { name: 'Первый' })).toHaveFocus();

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    fireEvent.keyDown(trigger, { key: 'ArrowUp' });
    expect(screen.getByRole('menuitem', { name: 'Третий' })).toHaveFocus();
  });

  it('стрелки, Home и End двигают фокус по кругу', () => {
    renderMenu(ITEMS);
    fireEvent.click(screen.getByRole('button', { name: 'Портал' }));
    const menu = screen.getByRole('menu');

    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(screen.getByRole('menuitem', { name: 'Второй' })).toHaveFocus();

    fireEvent.keyDown(menu, { key: 'End' });
    expect(screen.getByRole('menuitem', { name: 'Третий' })).toHaveFocus();

    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(screen.getByRole('menuitem', { name: 'Первый' })).toHaveFocus();

    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(screen.getByRole('menuitem', { name: 'Третий' })).toHaveFocus();

    fireEvent.keyDown(menu, { key: 'Home' });
    expect(screen.getByRole('menuitem', { name: 'Первый' })).toHaveFocus();
  });

  it('Escape закрывает меню и возвращает фокус на кнопку', () => {
    const trigger = renderMenu(ITEMS);
    fireEvent.click(trigger);

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('Tab закрывает меню, не перехватывая фокус', () => {
    const trigger = renderMenu(ITEMS);
    fireEvent.click(trigger);

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Tab' });

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).not.toHaveFocus();
  });

  it('клик вне меню закрывает его', () => {
    const trigger = renderMenu(ITEMS);
    fireEvent.click(trigger);

    fireEvent.pointerDown(document.body);

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('клик по кнопке повторно закрывает меню', () => {
    const trigger = renderMenu(ITEMS);
    fireEvent.click(trigger);

    fireEvent.click(trigger);

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('выбор пункта вызывает onSelect, закрывает меню и возвращает фокус', () => {
    const onSelect = vi.fn();
    const trigger = renderMenu([{ id: 'one', label: 'Первый', onSelect }]);
    fireEvent.click(trigger);

    fireEvent.click(screen.getByRole('menuitem', { name: 'Первый' }));

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('пункт с href — ссылка, пункт с checked — menuitemradio', () => {
    const trigger = renderMenu([
      { id: 'here', label: 'Здесь', checked: true },
      { id: 'there', label: 'Там', href: 'https://admin.example.com', checked: false },
    ]);
    fireEvent.click(trigger);

    expect(screen.getByRole('menuitemradio', { name: 'Здесь' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByRole('menuitemradio', { name: 'Там' })).toHaveAttribute(
      'href',
      'https://admin.example.com',
    );
  });
});
