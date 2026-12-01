import { createRef } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Button } from './button';

describe('Button', () => {
  it('по умолчанию type="button": не отправляет форму', () => {
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => {
      event.preventDefault();
    });
    render(
      <form onSubmit={onSubmit}>
        <Button>Сохранить</Button>
      </form>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(screen.getByRole('button')).toHaveAttribute('type', 'button');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('вызывает onClick и не вызывает его у отключённой кнопки', () => {
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Создать</Button>);

    fireEvent.click(screen.getByRole('button', { name: 'Создать' }));
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button onClick={onClick} disabled>
        Создать
      </Button>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Создать' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('помечает вариант и размер классами и отдаёт ref на кнопку', () => {
    const ref = createRef<HTMLButtonElement>();
    render(
      <Button ref={ref} variant="primary" size="lg">
        Войти
      </Button>,
    );

    expect(screen.getByRole('button')).toHaveClass('ob-button--primary', 'ob-button--lg');
    expect(ref.current).toBe(screen.getByRole('button'));
  });
});
