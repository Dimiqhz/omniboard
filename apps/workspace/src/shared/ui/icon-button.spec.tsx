import { fireEvent, render, screen } from '@testing-library/react';
import { IconButton } from './icon-button';

describe('IconButton', () => {
  it('получает доступное имя из label, иконка скрыта от диктора', () => {
    render(
      <IconButton label="Закрыть">
        <svg data-testid="icon" />
      </IconButton>,
    );

    const button = screen.getByRole('button', { name: 'Закрыть' });
    expect(button).toHaveAttribute('title', 'Закрыть');
    expect(screen.getByTestId('icon').parentElement).toHaveAttribute('aria-hidden', 'true');
  });

  it('вызывает onClick', () => {
    const onClick = vi.fn();
    render(
      <IconButton label="Закрыть" onClick={onClick}>
        <svg />
      </IconButton>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));

    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
