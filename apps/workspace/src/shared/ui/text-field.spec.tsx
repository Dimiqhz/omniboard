import { fireEvent, render, screen } from '@testing-library/react';
import { TextField } from './text-field';

describe('TextField', () => {
  it('связывает подпись с полем', () => {
    render(<TextField label="Название" />);

    expect(screen.getByLabelText('Название')).toBeInTheDocument();
  });

  it('передаёт атрибуты и события поля', () => {
    const onChange = vi.fn();
    render(
      <TextField label="Поиск" type="search" placeholder="Ключ или название" onChange={onChange} />,
    );

    const input = screen.getByLabelText('Поиск');
    fireEvent.change(input, { target: { value: 'OMNI' } });

    expect(input).toHaveAttribute('type', 'search');
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('показывает ошибку: поле невалидно и описано текстом ошибки', () => {
    render(<TextField label="Почта" error="Введите адрес почты" hint="Рабочая почта" />);

    const input = screen.getByLabelText('Почта');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Введите адрес почты');
    expect(input).toHaveAccessibleDescription('Рабочая почта Введите адрес почты');
  });

  it('без ошибки не помечает поле невалидным и не добавляет описание', () => {
    render(<TextField label="Почта" />);

    const input = screen.getByLabelText('Почта');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('passes the placeholder to the input and keeps the label', () => {
    render(<TextField label="Название" placeholder="Починить экспорт отчёта в CSV" />);

    const input = screen.getByLabelText('Название');
    expect(input).toHaveAttribute('placeholder', 'Починить экспорт отчёта в CSV');
    expect(screen.getByText('Название')).toBeInTheDocument();
  });
});
